#Requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$Site,             # 自己控制的 HTTPS 域名，不带路径
    [string]$SourceZip,        # 可选的 rclone v1.76.1 官方源码包
    [switch]$WorkerOnly        # 只生成可直接部署的 Worker
)

$ErrorActionPreference = 'Stop'
$Site = $Site.TrimEnd('/').ToLowerInvariant()
if ($Site -notmatch '^https://(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$') {
    throw '请输入完整的 HTTPS 域名，例如 https://drive.example.com，不要加端口、路径或参数。'
}
$domain = ([uri]$Site).Host
$dist = Join-Path $PSScriptRoot 'dist'                 # 部署文件
$windows = Join-Path $dist 'windows'                   # Windows 挂载程序
$proxy = Join-Path $dist 'worker'                      # 可直接粘贴到 Cloudflare 的单文件模块
$build = Join-Path $PSScriptRoot '.build'              # 本地源码和编译中间文件
$version = '1.76.1'                                    # 与补丁匹配的 rclone 版本
$sha256 = 'B8387B221C4B882926FFBE433879CF3B1FEBF17FE1FFC875005F40FD77C6EF15' # 官方源码 ZIP 摘要

function Read-DriveTemplate([string]$Name) {
    $text = [IO.File]::ReadAllText((Join-Path $PSScriptRoot $Name))
    return $text.Replace('drive.example.com',$domain)
}

New-Item -Path $proxy -ItemType Directory -Force | Out-Null
$page = (Read-DriveTemplate 'worker/page.mjs').Replace('export const PAGE', 'const PAGE')
$worker = Read-DriveTemplate 'worker/worker.mjs'
$import = '(?m)^import\s+\{\s*PAGE\s*\}\s+from\s+[''"]\./page\.mjs[''"];?'
if ($worker -notmatch $import -or $page -notmatch 'const PAGE\s*=') { throw 'Worker 页面模块导入格式已变化，无法打包。' }
$combined = $page + [Environment]::NewLine + ($worker -replace $import,'')
[IO.File]::WriteAllText("$proxy/worker.mjs",$combined)
Copy-Item -LiteralPath "$PSScriptRoot/worker/schema.sql" -Destination $proxy -Force
Write-Host "已生成 $proxy/worker.mjs，服务地址为 $Site"
if ($WorkerOnly) { return }
if (-not $IsWindows) { throw '编译 Windows 挂载程序请使用 Windows。仅生成代理可加 -WorkerOnly。' }
Get-Command git,go -ErrorAction Stop | Out-Null
New-Item -ItemType Directory -Force -Path $build,$windows | Out-Null
if (-not $SourceZip) {
    $SourceZip = Join-Path $build "rclone-$version.zip"
    if (-not (Test-Path -LiteralPath $SourceZip)) {
        Invoke-WebRequest -Uri "https://codeload.github.com/rclone/rclone/zip/refs/tags/v$version" -OutFile "$SourceZip.part"
        Move-Item -LiteralPath "$SourceZip.part" -Destination $SourceZip
    }
}
$SourceZip = (Resolve-Path -LiteralPath $SourceZip).Path
if ((Get-FileHash -LiteralPath $SourceZip -Algorithm SHA256).Hash -ne $sha256) {
    throw "rclone 源码包的 SHA-256 与指定版本不符，请核对 $SourceZip"
}
# 每次从原始 ZIP 解压，避免上一次构建的域名和补丁混入本次构建。
$temp = Join-Path $build ([guid]::NewGuid().ToString('N'))
[IO.Compression.ZipFile]::ExtractToDirectory($SourceZip,$temp)
$src = Join-Path $temp "rclone-$version"
$oldCgo = $env:CGO_ENABLED
Push-Location -LiteralPath $src
try {
    git init --quiet
    if ($LASTEXITCODE) { throw '无法初始化临时源码目录。' }
    git apply --whitespace=nowarn "$PSScriptRoot/rclone/webdav.patch"
    if ($LASTEXITCODE) { throw 'WebDAV 补丁没有应用成功，请确认使用了指定的源码版本。' }
    foreach ($file in 'drive_tus.go','drive_tus_test.go') {
        [IO.File]::WriteAllText("$src/backend/webdav/$file",(Read-DriveTemplate "rclone/$file"))
    }
    Copy-Item -LiteralPath "$PSScriptRoot/rclone/drive_main.go" -Destination $src
    $env:CGO_ENABLED = '0'
    go test -mod=readonly -run '^TestDrive' ./backend/webdav/
    if ($LASTEXITCODE) { throw '分块上传测试失败，请查看上方报错。' }
    go build -mod=readonly -trimpath -tags cmount -ldflags "-X github.com/rclone/rclone/fs.Version=v$version-drive-tus" -o "$windows/rclone-drive.exe" drive_main.go
    if ($LASTEXITCODE) { throw '编译 rclone-drive.exe 失败，请检查 Go 版本和依赖下载记录。' }
} finally {
    $env:CGO_ENABLED = $oldCgo
    Pop-Location
}
foreach ($script in 'Mount-GoogleDrive.ps1','Show-DriveProgress.ps1') {
    [IO.File]::WriteAllText("$windows/$script",(Read-DriveTemplate "windows/$script"))
}
Copy-Item -LiteralPath "$PSScriptRoot/windows/挂载谷歌云盘.cmd","$PSScriptRoot/windows/查看上传进度.cmd","$PSScriptRoot/rclone/COPYING" -Destination $windows -Force
Write-Host "已生成 $windows。先部署代理，再双击「挂载谷歌云盘.cmd」。"
