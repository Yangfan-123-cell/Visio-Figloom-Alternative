#requires -Version 5.1
# 资源管理器只传入一个文件路径。原文件始终只读，保存仍由编辑器的文件选择器授权。
param([Parameter(Mandatory = $true)][string]$ProjectPath)
$ErrorActionPreference = 'Stop'
$handoff = $null
$zh = [Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName -eq 'zh'
try {
    $file = Get-Item -LiteralPath $ProjectPath -ErrorAction Stop
    if ($file -isnot [IO.FileInfo] -or $file.Extension -ine '.figloom') {
        if ($zh) { throw '请选择 .figloom 工程。' }
        throw 'Choose a .figloom project.'
    }
    $index = Get-Item -LiteralPath (Join-Path $PSScriptRoot 'web\index.html')
    $edge = (Get-Item -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe').GetValue('')
    if (-not $edge -or -not (Test-Path -LiteralPath $edge -PathType Leaf)) {
        if ($zh) { throw '未找到 Microsoft Edge。请从 Figloom 首页打开文件。' }
        throw 'Microsoft Edge was not found. Open the file from the Figloom home screen.'
    }

    # file 页面无法直接读取任意路径。用随机文件名在同一安装目录传递一次快照，
    # 文件名和内容只按 Base64 数据传递，不拼接用户文本到命令行或可执行代码中。
    $id = [guid]::NewGuid().ToString('N')
    $name = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($file.Name))
    $modified = ([DateTimeOffset]$file.LastWriteTimeUtc).ToUnixTimeMilliseconds()
    $data = [Convert]::ToBase64String([IO.File]::ReadAllBytes($file.FullName))
    $handoff = Join-Path $index.DirectoryName "open-$id.html"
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
    [IO.File]::WriteAllText($handoff, $html, [Text.Encoding]::ASCII)
    $data = $html = $null
    $url = ([Uri]$index.FullName).AbsoluteUri + "#open=$id"
    Start-Process -FilePath $edge -ArgumentList "--app=$url" -WorkingDirectory $PSScriptRoot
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
