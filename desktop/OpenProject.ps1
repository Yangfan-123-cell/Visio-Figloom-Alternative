#requires -Version 5.1
# 快捷方式直接打开首页，资源管理器可额外传入一个只读的工程路径。
param([string]$ProjectPath)
$ErrorActionPreference = 'Stop'
$handoff = $null
$zh = [Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName -eq 'zh'

function Start-FigloomAssistant([string]$WebFolder) {
    $process = $null
    $ready = $false
    try {
        $node = Get-Command -Name node.exe -CommandType Application -ErrorAction SilentlyContinue |
            Select-Object -First 1
        if (!$node) { return 'missing' }

        # 用独立进程的管道传递一次性凭据。参数固定，工程内容及路径不交给 Node。
        $info = New-Object System.Diagnostics.ProcessStartInfo
        $info.FileName = $node.Source
        $info.WorkingDirectory = $WebFolder
        $info.Arguments = 'figloom-ai.mjs --desktop'
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.RedirectStandardOutput = $true
        $process = [Diagnostics.Process]::Start($info)
        $line = $process.StandardOutput.ReadLineAsync()
        if ($line.Wait(4000) -and $line.Result -cmatch '^([1-9][0-9]{0,4}):[0-9a-f]{64}$' -and [int]$Matches[1] -le 65535) {
            $ready = $true
            return $line.Result
        }
    } catch {
        # Node 未安装、版本不兼容或被系统限制时，编辑器照常打开。
    } finally {
        if ($process) {
            if (!$ready -and !$process.HasExited) {
                try { $process.Kill() } catch [InvalidOperationException] { }
            }
            $process.Dispose()
        }
    }
    return 'failed'
}

function Find-FigloomBrowser {
    foreach ($exe in 'msedge.exe', 'chrome.exe') {
        foreach ($root in 'HKCU:\SOFTWARE', 'HKLM:\SOFTWARE', 'HKLM:\SOFTWARE\WOW6432Node') {
            $key = Get-Item -LiteralPath "$root\Microsoft\Windows\CurrentVersion\App Paths\$exe" -ErrorAction SilentlyContinue
            if (!$key) { continue }
            $path = ([string]$key.GetValue('')).Trim('"')
            if ($path -and (Test-Path -LiteralPath $path -PathType Leaf)) { return $path }
        }
    }
}

try {
    # 安装版沿用 web/index.html 的存储路径，便携版与脚本同目录。
    $web = Join-Path $PSScriptRoot 'web'
    if (!(Test-Path -LiteralPath (Join-Path $web 'index.html') -PathType Leaf)) { $web = $PSScriptRoot }
    $index = Get-Item -LiteralPath (Join-Path $web 'index.html')
    $browser = Find-FigloomBrowser
    $name = $data = ''
    $modified = 0
    if ($ProjectPath) {
        $file = Get-Item -LiteralPath $ProjectPath
        if ($file -isnot [IO.FileInfo] -or $file.Extension -ine '.figloom') {
            if ($zh) { throw '请选择 .figloom 工程。' }
            throw 'Choose a .figloom project.'
        }
        $name = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($file.Name))
        $modified = ([DateTimeOffset]$file.LastWriteTimeUtc).ToUnixTimeMilliseconds()
        $data = [Convert]::ToBase64String([IO.File]::ReadAllBytes($file.FullName))
    }
    if (!$browser) {
        Start-Process -FilePath $index.FullName
        if (!$ProjectPath) { return }
        if ($zh) { throw '未找到 Edge 或 Chrome，请在首页选择「打开文件」。' }
        throw 'Edge or Chrome not found. Choose Open file on the home screen.'
    }

    # 地址中只有随机文件编号。先检查是否可以写入，便携目录只读时直接打开离线首页。
    $url = ([Uri]$index.FullName).AbsoluteUri
    $id = [guid]::NewGuid().ToString('N')
    $path = Join-Path $web "open-$id.html"
    try {
        $stream = [IO.File]::Open($path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        $handoff = $path
        $ai = Start-FigloomAssistant $web
        $html = @"
<!doctype html><meta charset="utf-8">
<div hidden id="payload" data-name="$name" data-modified="$modified" data-ai="$ai">$data</div>
<script>
if (parent !== window) {
  const el = document.getElementById('payload')
  parent.postMessage({ai: el.dataset.ai, name: el.dataset.name, modified: Number(el.dataset.modified), data: el.textContent}, '*')
}
</script>
"@
        $bytes = [Text.Encoding]::ASCII.GetBytes($html)
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Flush()
        $url += "#open=$id"
    } catch {
        if ($ProjectPath) {
            Start-Process -FilePath $browser -ArgumentList "--app=$url" -WorkingDirectory $env:SystemRoot
            if ($zh) { throw '无法传递工程，请在首页选择「打开文件」。' }
            throw 'Could not pass the project to Figloom. Choose Open file on the home screen.'
        }
    } finally {
        if ($stream) { $stream.Dispose() }
        $bytes = $data = $ai = $html = $null
    }
    # Windows PowerShell 会把 -WorkingDirectory 中的方括号解释为通配符。
    Start-Process -FilePath $browser -ArgumentList "--app=$url" -WorkingDirectory $env:SystemRoot
    # Edge 会把请求交给已有进程，不能用启动进程退出作为读取完成的信号。
    if ($handoff) { Start-Sleep -Seconds 45 }
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    $message = if ($zh) { '无法打开 Figloom。' } else { 'Could not open Figloom.' }
    [void][Windows.Forms.MessageBox]::Show("$message`n$($_.Exception.Message)", 'Figloom')
    exit 1
} finally {
    if ($handoff -and (Test-Path -LiteralPath $handoff -PathType Leaf)) {
        Remove-Item -LiteralPath $handoff -Force
    }
}
