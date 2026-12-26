#Requires -Version 7.4
param([switch]$Once)
$state = Join-Path $env:LOCALAPPDATA 'rclone-winfsp\drive.example.com' # 与挂载脚本使用同一份状态
$log = Join-Path $state 'mount.log'                        # 失败原因由挂载程序记录
$old = @{}                                                # 用上一次的字节数计算最近的速度
function Format-DriveBytes([long]$Bytes) {
    if ($Bytes -ge 1GB) { return ('{0:N2} GiB' -f ($Bytes/1GB)) }
    return ('{0:N2} MiB' -f ($Bytes/1MB))
}
do {
    if (-not $Once) { Clear-Host }
    Write-Host "Google Drive   R:\   $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Cyan
    Write-Host '这里显示云端已经确认的数据量。关闭本窗口不会中断上传。'
    $running = Get-CimInstance Win32_Process -Filter "Name='rclone-drive.exe'" | Where-Object { $_.CommandLine -like '*mount gdrive: R:*' }
    if (-not $running) { Write-Host '挂载程序未运行，请双击「挂载谷歌云盘」继续。' -ForegroundColor Yellow }
    $records = @(Get-ChildItem -LiteralPath "$state\uploads" -Filter '*.json' -File -ErrorAction SilentlyContinue)
    $last = @(Get-Content -LiteralPath $log -Tail 80 -ErrorAction SilentlyContinue)
    foreach ($file in $records) {
        try { $row = Get-Content -Raw -LiteralPath $file.FullName -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop } catch { continue }
        if ($row.Total -le 0) { continue }
        $prev = $old[$file.Name]
        $speed = ''
        if ($prev -and $row.Confirmed -gt $prev.Confirmed -and ([datetimeoffset]$row.Updated) -gt ([datetimeoffset]$prev.Updated)) {
            $rate = ($row.Confirmed - $prev.Confirmed) / (([datetimeoffset]$row.Updated)-([datetimeoffset]$prev.Updated)).TotalSeconds
            $speed = '  最近 {0}/s' -f (Format-DriveBytes $rate)
        }
        if (-not $prev -or $prev.Confirmed -ne $row.Confirmed) { $old[$file.Name] = $row }
        Write-Host ('  '+($row.Remote -replace '[\x00-\x1f]',' ')) -ForegroundColor White
        $ratio = [math]::Floor(10000.0*$row.Confirmed/$row.Total)/100
        Write-Host ('  {0:N2}%   {1} / {2}{3}' -f $ratio,(Format-DriveBytes $row.Confirmed),(Format-DriveBytes $row.Total),$speed)
        Write-Host ('  上次更新 '+([datetimeoffset]$row.Updated).LocalDateTime.ToString('yyyy-MM-dd HH:mm:ss'))
    }
    if ($records.Count -eq 0) { Write-Host '目前没有正在分块传输的文件。' }
    $events=@($last | Where-Object { $_ -match '云端已确认|Google Drive 分块上传失败|查询云端进度后重试|分块上传会话失败|查询上传进度失败' })
    if ($events.Count) {
        Write-Host '最近的上传记录' -ForegroundColor Cyan
        $events | Select-Object -Last 3 | ForEach-Object { Write-Host ($_ -replace '/tus/tus-[0-9a-f-]+','/tus/…') }
    }
    if (-not $Once) { Start-Sleep -Seconds 5 }
} until ($Once)
