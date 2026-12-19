$ErrorActionPreference = 'Stop'
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$ico = Join-Path $PSScriptRoot '..\assets\whathappen_icon.ico'
if (!(Test-Path -LiteralPath $ico -PathType Leaf)) { throw 'Missing application icon' }
& $compiler /nologo /codepage:65001 /target:winexe /optimize+ /r:System.Windows.Forms.dll /r:System.Drawing.dll "/win32icon:$ico" "/out:$PSScriptRoot\..\WhatHappen.exe" "$PSScriptRoot\Launcher.cs"
if ($LASTEXITCODE) { throw 'Launcher build failed' }

