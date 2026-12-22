#requires -Version 5.1
# 资源管理器只传入一个文件路径。原文件始终只读，保存仍由编辑器的文件选择器授权。
param([Parameter(Mandatory = $true)][string]$ProjectPath)
$ErrorActionPreference = 'Stop'
$handoff = $null
$zh = [Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName -eq 'zh'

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
    $file = Get-Item -LiteralPath $ProjectPath
    if ($file -isnot [IO.FileInfo] -or $file.Extension -ine '.figloom') {
        if ($zh) { throw '请选择 .figloom 工程。' }
        throw 'Choose a .figloom project.'
    }
    $index = Get-Item -LiteralPath (Join-Path $PSScriptRoot 'web\index.html')
    $browser = Find-FigloomBrowser
    if (!$browser) {
        Start-Process -FilePath $index.FullName -WorkingDirectory $env:SystemRoot
        if ($zh) { throw '未找到 Edge 或 Chrome，请在首页选择「打开文件」。' }
        throw 'Edge or Chrome not found. Choose Open file on the home screen.'
    }

    # 地址中只有随机文件编号，文件名和内容均按 Base64 数据传递。
    $url = ([Uri]$index.FullName).AbsoluteUri
    $id = [guid]::NewGuid().ToString('N')
    $name = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($file.Name))
    $modified = ([DateTimeOffset]$file.LastWriteTimeUtc).ToUnixTimeMilliseconds()
    $data = [Convert]::ToBase64String([IO.File]::ReadAllBytes($file.FullName))
    $path = Join-Path $index.DirectoryName "open-$id.html"
    $stream = $null
    try {
        $stream = [IO.File]::Open($path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        $handoff = $path
        $html = @"
<!doctype html><meta charset="utf-8">
<div hidden id="payload" data-name="$name" data-modified="$modified">$data</div>
<script>
if (parent !== window) {
  const el = document.getElementById('payload')
  parent.postMessage({name: el.dataset.name, modified: Number(el.dataset.modified), data: el.textContent}, '*')
}
</script>
"@
        $bytes = [Text.Encoding]::ASCII.GetBytes($html)
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Flush()
        $url += "#open=$id"
    } catch {
        Start-Process -FilePath $browser -ArgumentList "--app=$url" -WorkingDirectory $env:SystemRoot
        if ($zh) { throw '无法传递工程，请在首页选择「打开文件」。' }
        throw 'Could not pass the project to Figloom. Choose Open file on the home screen.'
    } finally {
        if ($stream) { $stream.Dispose() }
        $bytes = $data = $html = $null
    }
    # Windows PowerShell 会把 -WorkingDirectory 中的方括号解释为通配符。
    Start-Process -FilePath $browser -ArgumentList "--app=$url" -WorkingDirectory $env:SystemRoot
    # Edge 会把请求交给已有进程，不能用启动进程退出作为读取完成的信号。
    Start-Sleep -Seconds 45
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    $message = if ($zh) { '无法打开 Figloom 工程。' } else { 'Could not open the Figloom project.' }
    [void][Windows.Forms.MessageBox]::Show("$message`n$($_.Exception.Message)", 'Figloom')
    exit 1
} finally {
    if ($handoff -and (Test-Path -LiteralPath $handoff -PathType Leaf)) {
        Remove-Item -LiteralPath $handoff -Force
    }
}
