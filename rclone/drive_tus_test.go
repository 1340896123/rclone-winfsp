package webdav

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/rclone/rclone/lib/rest"
)

func TestDriveResume(t *testing.T) {
	b := bytes.Repeat([]byte("test"), (driveBlock/4)+3)
	var out bytes.Buffer
	creates := 0
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case "POST":
			creates++
			w.Header().Set("Location", "http://"+r.Host+"/tus/tus-12345678-0000-0000-0000-123456789012")
			w.WriteHeader(201)
		case "HEAD":
			w.Header().Set("Upload-Offset", strconv.Itoa(out.Len()))
			w.Header().Set("Upload-Length", strconv.Itoa(len(b)))
			w.WriteHeader(200)
		case "PATCH":
			if r.Header.Get("Upload-Offset") != strconv.Itoa(out.Len()) {
				t.Error("wrong offset")
				w.WriteHeader(409)
				return
			}
			_, _ = io.Copy(&out, r.Body)
			w.Header().Set("Upload-Offset", strconv.Itoa(out.Len()))
			w.WriteHeader(204)
		}
	}))
	defer ts.Close()
	obj := &Object{fs: &Fs{endpointURL: ts.URL + "/dav/", srv: rest.NewClient(ts.Client()).SetRoot(ts.URL + "/dav/")}, remote: "dir/文件 +.zip"}
	state := t.TempDir()
	run := func(buf []byte) error {
		return obj.driveUpload(context.Background(), bytes.NewReader(buf), int64(len(b)), time.Unix(100, 0), "application/zip", state)
	}
	if run(b[:driveBlock]) == nil {
		t.Fatal("truncated reader must fail")
	}
	if out.Len() != driveBlock {
		t.Fatalf("received %d bytes", out.Len())
	}
	if err := run(b); err != nil {
		t.Fatal(err)
	}
	if creates != 1 || !bytes.Equal(out.Bytes(), b) {
		t.Fatal("did not resume at confirmed offset")
	}
}

func TestDriveScope(t *testing.T) {
	obj := &Object{fs: &Fs{endpointURL: driveDAV}}
	uploadPath := "/tus/tus-12345678-0000-0000-0000-123456789012"
	if !obj.driveSessionOK("https://drive.example.com" + uploadPath) {
		t.Fatal("legitimate session rejected")
	}
	for _, u := range []string{"http://drive.example.com" + uploadPath, "https://example.invalid" + uploadPath, "https://drive.example.com/dav/example", "https://drive.example.com" + uploadPath + "?redirect=x"} {
		if obj.driveSessionOK(u) {
			t.Fatal("unauthorized upload endpoint accepted")
		}
	}
}

func TestDriveLostReply(t *testing.T) {
	var data bytes.Buffer
	count := 0
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case "PATCH":
			count++
			_, _ = io.Copy(&data, r.Body)
			// 模拟云端已经写完，但客户端收到网关超时。
			w.WriteHeader(504)
		case "HEAD":
			w.Header().Set("Upload-Offset", strconv.Itoa(data.Len()))
			w.Header().Set("Upload-Length", strconv.Itoa(data.Len()))
			w.WriteHeader(200)
		}
	}))
	defer ts.Close()
	obj := &Object{fs: &Fs{srv: rest.NewClient(ts.Client())}, remote: "a.bin"}
	progress := driveProgress{URL: ts.URL, Total: 4}
	err := obj.drivePatch(context.Background(), &progress, 0, []byte("data"))
	if err != nil || count != 1 || progress.Confirmed != 4 || data.String() != "data" {
		t.Fatalf("unexpected retransmission: %d, %v", count, err)
	}
}
