@echo off
setlocal DisableDelayedExpansion
start "" /min /D "%~dp0." "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -Command "$app=[Environment]::CurrentDirectory; try { & ($app+'\OpenProject.ps1') } catch { Start-Process -FilePath ($app+'\index.html') -WorkingDirectory $env:SystemRoot }"
