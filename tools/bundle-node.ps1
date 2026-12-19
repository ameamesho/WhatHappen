param([string]$NodePath = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source)
$ErrorActionPreference = 'Stop'
$version = '26.13.1'
$expected = 'F5109DC868EC38703AD8F305E0ACEECE717CB60D4889873F434017AF4E96CCCB'
# https://nodejs.org/dist/v26.13.1/SHASUMS256.txt (win-x64/node.exe)
if ((Get-FileHash -LiteralPath $NodePath).Hash -ne $expected) { throw "Expected official Windows x64 Node.js $version" }
$runtime = Join-Path $PSScriptRoot '..\runtime'
New-Item -Path $runtime -ItemType Directory -Force | Out-Null
$license = Join-Path $runtime 'LICENSE.txt'
Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/nodejs/node/v$version/LICENSE" -OutFile $license
if ((Get-FileHash -LiteralPath $license).Hash -ne '8E603AA87C70D36E497004F0DEC63111511CB61B7D65ACE12E10EA791599286C') { throw 'Invalid license' }
Copy-Item -LiteralPath $NodePath -Destination (Join-Path $runtime 'node.exe')

