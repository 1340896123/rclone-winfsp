#Requires -Version 7.4
param([switch]$NoOpen, [switch]$CheckOnly)

$ErrorActionPreference = 'Stop'
$site = 'https://drive.example.com'                       # 用户指定的 Google Drive 代理
$dav = "$site/dav/"                                     # 代理对外提供的 WebDAV 路径
$letter = 'R:'                                          # Windows 资源管理器中的盘符
$mountExe = Join-Path $PSScriptRoot 'rclone-drive.exe' # 支持 tus 续传的挂载程序
$state = Join-Path $env:LOCALAPPDATA 'rclone-winfsp\drive.example.com' # 保存本机凭据、缓存和运行记录
$credentials = Join-Path $state 'WebDAV.xml'             # 用当前 Windows 用户的密钥保护应用密码
$log = Join-Path $state 'mount.log'                      # 记录连接或上传失败的具体原因

function Test-DriveLogin([pscredential]$Account) {
    # 只验证根目录能否访问，不获取或显示文件名。禁止把认证信息带到重定向地址。
    $reply = Invoke-WebRequest -Uri $dav -CustomMethod PROPFIND -Headers @{Depth='0'} -Authentication Basic -Credential $Account -MaximumRedirection 0 -SkipHttpErrorCheck -ConnectionTimeoutSeconds 10 -OperationTimeoutSeconds 30
    if ($reply.StatusCode -eq 401) { return $false }
    if ($reply.StatusCode -ne 207) {
        $detail = try { ($reply.Content | ConvertFrom-Json).error } catch { $reply.StatusDescription }
        throw "无法读取云盘根目录，代理返回 HTTP $($reply.StatusCode) $detail。请在 $site 重新登录并确认能浏览文件。"
    }
    return $true
}

function Read-DriveAccount {
    Write-Host "请在 $site 登录 Google，然后点「WebDAV / Rclone」→「创建应用密码」。"
    Write-Host '请使用网站生成的应用密码。不要输入 Google 账号密码。'
    if (-not $NoOpen) { Start-Process -FilePath $site }
    $email = (Read-Host '登录网站时使用的邮箱').Trim()
    if ($email -notmatch '^[^\s@:]+@[^\s@:]+\.[^\s@:]+$') { throw '请输入登录网站时使用的完整邮箱地址。' }
    $password = Read-Host '粘贴应用密码后按回车（输入时隐藏）' -AsSecureString
    if ($password.Length -ne 43) { throw '应用密码应为网站生成的 43 个字符。请重新复制，避免带上空格。' }
    return [pscredential]::new($email, $password)
}

function Start-DriveMount([pscredential]$Account) {
    # 密码只通过管道和本次 rclone 子进程环境传递，不写入命令行或日志。
    $masked = $Account.GetNetworkCredential().Password | & $mountExe obscure - --config NUL
    if ($LASTEXITCODE -ne 0 -or -not $masked) { throw 'rclone 无法处理应用密码，请检查上方报错。' }
    $settings = @{
        RCLONE_CONFIG_GDRIVE_TYPE   = 'webdav'          # 使用标准 WebDAV
        RCLONE_CONFIG_GDRIVE_URL    = $dav              # 只将凭据发给指定代理
        RCLONE_CONFIG_GDRIVE_VENDOR = 'other'           # 使用代理要求的通用模式
        RCLONE_CONFIG_GDRIVE_USER   = $Account.UserName # 网站认可的邮箱
        GDRIVE_DAV_PASS            = $masked           # 避免密码随机编码改变原有缓存目录
        GDRIVE_TUS_STATE           = "$state\uploads"  # 只记录代理会话和已确认的字节数
    }
    $options = @(
        'mount', 'gdrive:', $letter, '--config', 'NUL', '--network-mode', '--volname', '"Google Drive"'
        '--vfs-cache-mode', 'full', '--cache-dir', ('"{0}\cache"' -f $state) # 兼容需要随机读写的程序
        '--vfs-cache-max-size', '10G', '--vfs-cache-max-age', '24h'          # 自动清理用完的缓存
        '--dir-cache-time', '1m', '--poll-interval', '0'                      # WebDAV 不支持主动推送目录变化
        '--log-file', ('"{0}"' -f $log), '--log-file-max-size', '5M', '--log-file-max-backups', '2'
        '--log-level', 'NOTICE', '--no-console'
    )
    $process = Start-Process -FilePath $mountExe -ArgumentList $options -Environment $settings -WindowStyle Hidden -PassThru
    for ($attempt = 0; $attempt -lt 80; $attempt++) {
        Start-Sleep -Milliseconds 250
        if ($process.HasExited) {
            if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 4 | Out-Host }
            throw "rclone 已退出，退出码 $($process.ExitCode)。详细记录在 $log"
        }
        if ([IO.DriveInfo]::GetDrives().Name -contains "$letter\") {
            if (-not [IO.Directory]::Exists("$letter\")) { throw "Windows 已分配 $letter 但无法访问根目录。请查看 $log" }
            Write-Host "谷歌云盘已挂载到 $letter\。超过 32 MiB 的文件会自动分块上传，云端保存为一个完整文件。"
            if (-not $NoOpen) { Start-Process -FilePath explorer.exe -ArgumentList "$letter\" }
            return
        }
    }
    throw "等待 20 秒后仍未看到 $letter。请检查 WinFsp 服务和日志 $log"
}

try {
    if (-not (Test-Path -LiteralPath $mountExe)) { throw "找不到支持分块上传的挂载程序 $mountExe" }
    if (-not (Get-Service -Name 'WinFsp.Launcher' -ErrorAction SilentlyContinue)) { throw '本机没有安装 WinFsp。' }
    if ([IO.DriveInfo]::GetDrives().Name -contains "$letter\") {
        $active = Get-CimInstance Win32_Process -Filter "Name = 'rclone-drive.exe'" | Where-Object {
            $_.ExecutablePath -eq $mountExe -and $_.CommandLine.Contains("mount gdrive: $letter ") -and $_.CommandLine.Contains($log)
        }
        if (-not $active) { throw "其他磁盘已占用 $letter。请先释放这个盘符。" }
        Write-Host "谷歌云盘已在 $letter\"
        if (-not $NoOpen -and -not $CheckOnly) { Start-Process -FilePath explorer.exe -ArgumentList "$letter\" }
        exit 0
    }

    Write-Host "正在检查 $site 的登录服务。"
    $health = Invoke-RestMethod -Uri "$site/health" -MaximumRedirection 0 -ConnectionTimeoutSeconds 10 -OperationTimeoutSeconds 15
    if ($health.status -ne 'ok' -or $health.configured -ne $true) {
        throw '代理尚未配置好 Google 登录。请在 Worker 中检查 GOOGLE_CLIENT_ID 和 GOOGLE_CLIENT_SECRET，配置好后再次双击挂载。'
    }
    $features = Invoke-WebRequest -Uri $dav -Method Options -MaximumRedirection 0 -ConnectionTimeoutSeconds 10 -OperationTimeoutSeconds 20
    if ($features.Headers['Tus-Version'] -notcontains '1.0.0') { throw '代理没有启用 tus 1.0，请先部署支持分块上传的 Worker。' }
    if ($CheckOnly) { Write-Host '代理已配置 Google 登录和分块上传。'; exit 0 }
    New-Item -ItemType Directory -Force -Path $state | Out-Null
    $account = $null
    if (Test-Path -LiteralPath $credentials) {
        $account = Import-Clixml -LiteralPath $credentials
        if (-not (Test-DriveLogin $account)) {
            Write-Host '代理返回 401，之前保存的应用密码已无法登录，需要重新创建。'
            $account = $null
        }
    }
    if (-not $account) {
        $account = Read-DriveAccount
        if (-not (Test-DriveLogin $account)) { throw '代理返回 401。请确认邮箱和应用密码来自同一次网站登录。' }
        $account | Export-Clixml -LiteralPath $credentials
    }
    Start-DriveMount $account
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
