# rclone-winfsp

把 Google Drive 挂到 Windows 的 `R:\`。在资源管理器里复制、重命名或打开文件，就能直接操作云盘。

超过 **32 MiB** 的文件会自动分块上传。断网后，客户端先查询 Google Drive 已收到多少数据，再补传剩下的部分。上传完成后，云端只有一个保留原文件名的文件，手机和网页端都可以直接打开。

## 工作方式

```text
Windows 资源管理器
  └─ WinFsp + rclone-drive.exe
       ├─ 目录、下载和小文件写入 → WebDAV
       └─ 大文件写入 → tus 1.0，每块最多 32 MiB
                         ↓
               Cloudflare Worker
                         ↓
              Google Drive 上传会话
```

客户端基于 [rclone v1.76.1](https://github.com/rclone/rclone/tree/v1.76.1) 编译。仓库只保存新增的 Go 代码和 [WebDAV 补丁](rclone/webdav.patch)。Worker 同时提供网页文件管理、Google 登录和 WebDAV 应用密码管理。

## 1. 构建

准备一台 Windows x64 电脑，安装 [WinFsp](https://winfsp.dev/)、[PowerShell 7.4 或更高版本](https://github.com/PowerShell/PowerShell/releases)、Git 和 Go 1.26。运行测试还可以使用 Node.js 24。

在 PowerShell 7 中执行下面的命令，把 `drive.example.com` 换成自己控制的 Cloudflare 域名。只填 HTTPS 域名，不加 `/dav/`。

```powershell
git clone https://github.com/1340896123/rclone-winfsp.git
Set-Location rclone-winfsp
pwsh -NoProfile -File .\Build.ps1 -Site https://drive.example.com
```

构建脚本下载并校验指定版本的 rclone 源码，应用补丁，运行 Go 测试，然后生成以下文件。

| 路径 | 用途 |
| --- | --- |
| `dist/worker/worker.mjs` | 包含网页和服务端逻辑的完整 Worker 模块 |
| `dist/worker/schema.sql` | 初始化 Cloudflare D1 的表和索引 |
| `dist/windows/挂载谷歌云盘.cmd` | 登录并挂载，重复运行会打开已挂载的盘 |
| `dist/windows/查看上传进度.cmd` | 按云端已确认的字节数显示上传进度 |

只部署网页和代理时可以加 `-WorkerOnly`。已经下载过官方源码 ZIP 时，可以用 `-SourceZip 路径` 指定本地文件。更换域名后需要重新构建客户端和 Worker。

## 2. 部署代理

1. 在 Google Cloud 项目中启用 Google Drive API，配置 OAuth 同意屏幕，创建类型为「Web 应用」的 OAuth 客户端。把 `https://drive.example.com/oauth/callback` 加入获授权的重定向 URI。应用处于测试状态时，记得添加自己的测试账号。
2. 在 Cloudflare 创建 D1 数据库，在数据库控制台执行 [schema.sql](worker/schema.sql)。脚本可以重复运行。
3. 创建 Worker，将 `dist/worker/worker.mjs` 的完整内容粘贴到代码编辑器。把上一步的数据库绑定到 Worker，变量名填 `DB`，并为 Worker 绑定构建时填写的自定义域名。
4. 在 Worker 设置中添加下表的四个 Secret，再部署。不要把真实值写入代码、截图或 Git 仓库。

| 名称 | 内容 |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth 客户端 ID |
| `GOOGLE_CLIENT_SECRET` | 对应的 OAuth 客户端密钥 |
| `ALLOWED_EMAILS` | 允许登录的 Google 邮箱，多个邮箱用英文逗号分隔 |
| `APP_KEY` | 用来加密 Google 令牌和上传会话的 32 字节随机密钥，使用无填充的 Base64URL 编码 |

首次部署时，在本机生成一次 `APP_KEY`，把结果保存到安全的位置。更新已有 Worker 时应保留原密钥，否则旧令牌和未完成的上传会话将无法解密。

```powershell
$bytes = [Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
[Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
```

用下面的命令检查服务。第一条应显示 `configured = True`，第二条应返回 `1.0.0`。最后还要实际登录一次，确认 Google 授权和数据库都能正常使用。

```powershell
$site = 'https://drive.example.com'
Invoke-RestMethod "$site/health"
(Invoke-WebRequest "$site/dav/" -Method Options).Headers['Tus-Version']
```

## 3. 挂载和上传

1. 保持 `dist/windows` 目录里的文件放在一起。确认 `R:` 空闲，用当前用户双击 **挂载谷歌云盘.cmd**。
2. 在打开的网页中使用 Google 登录，进入「WebDAV / Rclone」，点击「创建应用密码」。
3. 回到挂载窗口，输入登录邮箱，再粘贴应用密码。输入时不会显示密码。验证通过后，程序会打开 `R:\`。
4. 把文件复制到挂载盘，关闭写入文件的程序。双击 **查看上传进度.cmd** 可以看已传大小和最近的重试原因。关闭进度窗口不会停止上传。

**资源管理器显示复制结束时，文件可能仍在本地缓存中。** 确认上传完成前，请保留本地缓存和原文件。首次使用时，建议先传一个大于 95 MiB 的测试文件，在 Google Drive 网页端确认文件名和大小，再下载比对。

退出登录或重启电脑后，双击挂载脚本即可再次挂载。程序会查询代理保存的进度，并核对本地已传分块的 SHA-256 摘要。会话过期或文件内容发生变化时会重新上传。

## 常见问题

| 现象 | 排查方法 |
| --- | --- |
| HTTP 413 | 这个 Worker 的普通 WebDAV 单次 PUT 限制为 95 MiB。请使用构建出来的 `rclone-drive.exe` 和配套挂载脚本，并确认代理支持 tus。 |
| HTTP 401 | 检查登录邮箱和应用密码。在网页撤销旧应用密码后，重新创建并挂载。 |
| 浏览器提示 `redirect_uri_mismatch` | 核对 OAuth 回调的协议、域名和 `/oauth/callback` 路径，末尾不加斜杠。 |
| 本地空间不足 | VFS 使用完整文件缓存。10 GiB 是可清理缓存的目标大小，待上传的文件仍会占用实际空间。请给大文件留足空间。 |
| 需要查看详细错误 | 查看 `%LOCALAPPDATA%\rclone-winfsp\你的域名\mount.log`。分享日志前请遮盖私人文件名和会话地址。 |

本机应用密码通过 Windows 当前用户的凭据保护机制保存。代理持有 Google Drive 授权，并会处理上传和下载的内容，请仅使用自己信任的部署。此项目申请 Google Drive 读写权限，删除或移动挂载盘上的文件也会改变云端内容。

## 开发与测试

- [rclone/](rclone/) 包含挂载入口、上传实现、测试和补丁。构建时会验证断点续传、会话地址限制、服务端收到分块但客户端丢失响应等情况。
- [worker/](worker/) 包含网页、代理和数据库结构。执行 `node worker/test.mjs` 可在本机模拟 Google Drive，验证鉴权、中文文件名、分块偏移、重复请求和末块处理。
- [windows/](windows/) 是挂载和进度脚本的模板。实际使用时请运行构建输出目录中的脚本。

上传接口采用 [tus 1.0](https://tus.io/protocols/resumable-upload) 的创建、查询进度和追加数据操作，后端接入 [Google Drive 可续传上传](https://developers.google.com/workspace/drive/api/guides/manage-uploads)。非末块需要按 256 KiB 对齐。rclone 的版权和许可见 [rclone/COPYING](rclone/COPYING)。
