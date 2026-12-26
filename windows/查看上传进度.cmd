@echo off
title Google Drive - Uploads
"%ProgramFiles%\PowerShell\7\pwsh.exe" -NoLogo -NoProfile -File "%~dp0Show-DriveProgress.ps1"
if errorlevel 1 pause
