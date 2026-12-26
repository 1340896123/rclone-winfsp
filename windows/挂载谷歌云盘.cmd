@echo off
title Google Drive - Rclone
"%ProgramFiles%\PowerShell\7\pwsh.exe" -NoLogo -NoProfile -File "%~dp0Mount-GoogleDrive.ps1"
if errorlevel 1 pause
