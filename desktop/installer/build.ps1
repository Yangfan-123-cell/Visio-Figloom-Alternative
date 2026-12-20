#requires -Version 5.1
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
# 从 npm 启动时可能继承其他版本 PowerShell 的模块目录，显式加载当前版本的工具模块。
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1')
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$stage = Join-Path $root 'dist'
$cache = Join-Path $root '.local\installer-tools'
$icon = Join-Path $root 'desktop\Figloom.ico'
$launcher = Join-Path $root 'desktop\OpenProject.ps1'
$source = Join-Path $PSScriptRoot 'Figloom.wxs'
$package = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json
if ($package.version -notmatch '^(\d+\.\d+\.\d+)(?:[-+].*)?$') { throw 'Invalid package.json version.' }
$version = $Matches[1]
$output = Join-Path $root "Figloom-Setup-$version-x64.msi"

# 安装清单须与网页构建输出一致，避免漏装新依赖或分发调试文件。
[xml]$manifest = Get-Content -Raw -Encoding UTF8 -LiteralPath $source
$files = $manifest.GetElementsByTagName('File') | Where-Object { $_.Source.StartsWith('$(var.Stage)\') } |
    ForEach-Object { $_.Source.Replace('$(var.Stage)\', '') }
$staged = Get-ChildItem -LiteralPath $stage -File -Force -Recurse |
    ForEach-Object { $_.FullName.Substring($stage.Length + 1) }
$diff = Compare-Object -ReferenceObject $files -DifferenceObject $staged
if ($diff) {
    throw "Check dist against Figloom.wxs. Missing (<=) or unexpected (=>) files: $($diff | Out-String)"
}
if (!(Test-Path -LiteralPath $icon -PathType Leaf)) { throw "Missing $icon" }

# WiX SDK 自带 .NET Framework 版命令行，不需要全局安装 WiX 或 .NET SDK。
$sdkVersion = '4.0.6'
$name = "wixtoolset.sdk.$sdkVersion.nupkg"
$archive = Join-Path $cache $name
$sha256 = '029C37C6490A810F61BCD375DD661ACE04C328640A9DADAEF1E7149BC14FF0F6'
New-Item -ItemType Directory -Path $cache -Force | Out-Null
if (!(Test-Path -LiteralPath $archive -PathType Leaf)) {
    $uri = "https://api.nuget.org/v3-flatcontainer/wixtoolset.sdk/$sdkVersion/$name"
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -Uri $uri -UseBasicParsing -OutFile "$archive.part"
    Move-Item -LiteralPath "$archive.part" -Destination $archive
}
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $sha256) {
    throw "WiX SDK checksum mismatch. Check or replace $archive"
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$tools = Join-Path $cache "wix-$sdkVersion"
$prefix = 'tools/net472/x64/'
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    foreach ($entry in $zip.Entries) {
        if (!$entry.FullName.StartsWith($prefix) -or !$entry.Name) { continue }
        $target = Join-Path $tools $entry.FullName
        New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
    }
} finally {
    $zip.Dispose()
}

$wix = Join-Path $tools "${prefix}wix.exe"
$msi = Join-Path $cache "Figloom-$version.msi"
& $wix build -arch x64 -d "Version=$version" -d "Stage=$stage" -d "AppIcon=$icon" -d "ProjectLauncher=$launcher" -pdbtype none -out $msi $source
if ($LASTEXITCODE -ne 0) { throw "WiX build failed ($LASTEXITCODE)" }
Copy-Item -LiteralPath $msi -Destination $output -Force
Write-Host "Built $output"
