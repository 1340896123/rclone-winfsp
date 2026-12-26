package webdav

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"time"

	"github.com/rclone/rclone/fs"
	"github.com/rclone/rclone/lib/rest"
)

// 使用代理允许的 32 MiB 分块，末块按实际长度上传。
const driveBlock = 32 << 20
const driveDAV = "https://drive.example.com/dav/"

var driveSessionPath = regexp.MustCompile("^/tus/tus-[0-9a-f-]{36}$")

type driveProgress struct {
	URL       string    // 代理上的 tus 会话，需要应用密码才能使用
	Remote    string    // 在挂载盘中显示的相对路径
	Total     int64     // 文件总字节数
	Confirmed int64     // Google Drive 已确认的字节数
	Digests   []string  // 各块内容摘要，避免本地文件变化后错接旧数据
	Updated   time.Time // 上次收到确认的时间
}

func (s *driveProgress) save(name string) error {
	s.Updated = time.Now()
	data, err := json.Marshal(s)
	if err != nil {
		return err
	}
	if err = os.WriteFile(name+".tmp", data, 0600); err != nil {
		return err
	}
	return os.Rename(name+".tmp", name)
}

func (o *Object) driveSessionOK(raw string) bool {
	base, err := url.Parse(o.fs.endpointURL)
	if err != nil {
		return false
	}
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == base.Scheme && u.Host == base.Host && u.User == nil && u.RawQuery == "" && u.Fragment == "" && u.RawPath == "" && driveSessionPath.MatchString(u.Path)
}

func (o *Object) startDriveUpload(ctx context.Context, total int64, mime string) (string, error) {
	dir, _ := path.Split(o.filePath())
	n := int64(0)
	meta := &Upload{Metadata: Metadata{"filename": path.Base(o.remote), "filetype": mime}}
	r, err := o.fs.srv.Call(ctx, &rest.Opts{Method: "POST", Path: dir, ContentLength: &n, NoResponse: true, NoRedirect: true, ExtraHeaders: map[string]string{
		"Tus-Resumable": "1.0.0", "Upload-Length": strconv.FormatInt(total, 10), "Upload-Metadata": meta.EncodedMetadata(),
	}})
	if err != nil {
		return "", fmt.Errorf("创建分块上传会话失败: %w", err)
	}
	loc := r.Header.Get("Location")
	if r.StatusCode != 201 || !o.driveSessionOK(loc) {
		return "", fmt.Errorf("代理未返回有效的同域上传地址，HTTP %d", r.StatusCode)
	}
	return loc, nil
}

var errDriveExpired = errors.New("代理上的上传会话已过期")

func (o *Object) driveOffset(ctx context.Context, s *driveProgress) (int64, error) {
	r, err := o.fs.srv.Call(ctx, &rest.Opts{Method: "HEAD", RootURL: s.URL, NoResponse: true, NoRedirect: true, ExtraHeaders: map[string]string{"Tus-Resumable": "1.0.0"}})
	if r != nil && (r.StatusCode == 404 || r.StatusCode == 410) {
		return 0, errDriveExpired
	}
	if err != nil {
		return 0, err
	}
	n, err := strconv.ParseInt(r.Header.Get("Upload-Offset"), 10, 64)
	if err != nil || n < 0 || n > s.Total || r.Header.Get("Upload-Length") != strconv.FormatInt(s.Total, 10) {
		return 0, fmt.Errorf("代理返回的文件长度或上传位置无效，位置为 %q", r.Header.Get("Upload-Offset"))
	}
	return n, nil
}

func (o *Object) drivePatch(ctx context.Context, s *driveProgress, begin int64, block []byte) error {
	end := begin + int64(len(block))
	var last error
	for attempt := 0; attempt < 9; attempt++ {
		if attempt > 0 {
			fs.Logf(o, "上传到 %d 字节时出现错误，查询云端进度后重试（第 %d 次）: %v", s.Confirmed, attempt, last)
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(time.Second << min(attempt-1, 5)):
			}
			ack, err := o.driveOffset(ctx, s)
			if errors.Is(err, errDriveExpired) {
				return err
			}
			if err != nil {
				last = err
				continue
			}
			if ack < begin || ack > end {
				return fmt.Errorf("云端位置 %d 超出本地块范围 %d 到 %d", ack, begin, end)
			}
			s.Confirmed = ack
			if ack == end {
				return nil
			}
		}
		n := end - s.Confirmed
		r, err := o.fs.srv.Call(ctx, &rest.Opts{Method: "PATCH", RootURL: s.URL, ContentLength: &n, Body: bytes.NewReader(block[s.Confirmed-begin:]), NoResponse: true, NoRedirect: true, ContentType: "application/offset+octet-stream", ExtraHeaders: map[string]string{
			"Tus-Resumable": "1.0.0", "Upload-Offset": strconv.FormatInt(s.Confirmed, 10),
		}})
		if err == nil && r.StatusCode == http.StatusNoContent && r.Header.Get("Upload-Offset") == strconv.FormatInt(end, 10) {
			s.Confirmed = end
			return nil
		}
		last = err
		if last == nil {
			last = fmt.Errorf("代理未确认到第 %d 字节，HTTP %d", end, r.StatusCode)
		}
		if r != nil && (r.StatusCode == 401 || r.StatusCode == 403 || r.StatusCode == 404 || r.StatusCode == 410 || r.StatusCode == 413) {
			return last
		}
	}
	return fmt.Errorf("重试后仍无法上传到第 %d 字节: %w", end, last)
}

func (o *Object) driveUpload(ctx context.Context, in io.Reader, total int64, mod time.Time, mime, state string) error {
	if err := os.MkdirAll(state, 0700); err != nil {
		return err
	}
	key := sha256.Sum256([]byte(fmt.Sprintf("%s\x00%s\x00%d\x00%d", o.fs.opt.User, o.filePath(), total, mod.UnixNano())))
	name := filepath.Join(state, fmt.Sprintf("%x.json", key))
	var s driveProgress
	raw, err := os.ReadFile(name)
	if err == nil {
		if json.Unmarshal(raw, &s) != nil || s.Total != total || !o.driveSessionOK(s.URL) {
			return fmt.Errorf("上传进度记录无效，已保留缓存: %s", name)
		}
		ack, e := o.driveOffset(ctx, &s)
		if errors.Is(e, errDriveExpired) {
			s = driveProgress{}
			fs.Logf(o, "旧会话已过期，重新上传")
		}
		if e != nil && !errors.Is(e, errDriveExpired) {
			return fmt.Errorf("查询上传进度失败: %w", e)
		}
		s.Confirmed = ack
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if s.URL == "" {
		s.Total = total
		s.Remote = o.remote
		s.URL, err = o.startDriveUpload(ctx, total, mime)
		if err != nil {
			return err
		}
		if err = s.save(name); err != nil {
			return err
		}
	}
	fs.Logf(o, "开始分块上传，云端已确认 %d / %d 字节，每块最多 32 MiB", s.Confirmed, total)
	data := make([]byte, driveBlock)
	for begin := int64(0); begin < total; begin += driveBlock {
		if err = ctx.Err(); err != nil {
			return err
		}
		block := data[:min(int64(driveBlock), total-begin)]
		if _, err = io.ReadFull(in, block); err != nil {
			return fmt.Errorf("读取本地文件第 %d 字节失败: %w", begin, err)
		}
		digest := fmt.Sprintf("%x", sha256.Sum256(block))
		i := int(begin / driveBlock)
		if i < len(s.Digests) && s.Digests[i] != digest || i >= len(s.Digests) && s.Confirmed > begin {
			// 先放弃这次传输，VFS 重试会从新的输入流开头读取。
			if err = os.Rename(name, name+".stale"); err != nil {
				return err
			}
			return fmt.Errorf("第 %d 块内容和进度记录不一致，已放弃旧会话，等待重新读取文件", i+1)
		}
		if i == len(s.Digests) {
			s.Digests = append(s.Digests, digest)
			if err = s.save(name); err != nil {
				return err
			}
		}
		if s.Confirmed >= begin+int64(len(block)) {
			continue
		}
		if err = o.drivePatch(ctx, &s, begin, block); err != nil {
			return err
		}
		if err = s.save(name); err != nil {
			return err
		}
		if i == 0 || (i+1)%16 == 0 || s.Confirmed == total {
			percent := float64(s.Confirmed*10000/total) / 100
			fs.Logf(o, "云端已确认 %d / %d 字节（%.2f%%）", s.Confirmed, total, percent)
		}
	}
	if s.Confirmed != total {
		return fmt.Errorf("云端只确认了 %d / %d 字节", s.Confirmed, total)
	}
	if err = os.Remove(name); err != nil && !errors.Is(err, os.ErrNotExist) {
		fs.Logf(o, "已上传，清理进度记录时出错: %v", err)
	}
	return nil
}

// 密码由启动脚本传入，避免 rclone 每次加密后的随机值改变 VFS 缓存目录。
func drivePassword(opt *Options) {
	if opt.URL == driveDAV && os.Getenv("GDRIVE_TUS_STATE") != "" && os.Getenv("GDRIVE_DAV_PASS") != "" {
		opt.Pass = os.Getenv("GDRIVE_DAV_PASS")
	}
}
func driveState() string { return os.Getenv("GDRIVE_TUS_STATE") }
