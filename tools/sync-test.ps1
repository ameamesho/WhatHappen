#Requires -Version 7.0
# Deploy only program files. Never mirror or clean the test root.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$source = (Get-Item -LiteralPath "$PSScriptRoot/..").FullName
$parent = Split-Path -Parent $source
$target = Join-Path $parent 'WhatHappen-Test'
if ($target -eq $source) { throw 'Run from the development checkout.' }
function Assert-PlainPath([string]$path) {
    if ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Unexpected link: $path"
    }
}
Assert-PlainPath $parent
Assert-PlainPath $source
if (Test-Path -LiteralPath $target) {
    Assert-PlainPath $target
    if (Test-Path -LiteralPath "$target/.git") { throw 'Test folder must not be a Git checkout.' }
}
$version = (Get-Content "$source/plugins/UMAD/manifest.json" -Raw | ConvertFrom-Json).version
$package = "packages/UMAD-$version.whp"
function Test-ProgramFile([string]$name) {
    if ($name.Contains('..') -or $name.Contains('\')) { return $false }
    return $name -match '^(?:[\w-]+\.(?:mjs|js)|index\.html|Start\.cmd|(?:README|CONNECTORS)\.md|(?:trusted-packages|fflogs\.example|connectors\.example)\.json|adapters/[\w-]+\.mjs|(?:maps|assets)/[\w ./-]+\.(?:svg|png|webp|ico)|plugins/[\w-]+/(?:(?:mechanics/|solutions/)?[\w-]+\.mjs|view\.js|manifest\.json|waymarks\.json|rules\.json|(?:assets|maps)/[\w ./-]+\.(?:svg|png|webp))|examples/umad-patch\.json|packages/(?:UMAD|TRAINING)-\d+\.\d+\.\d+\.whp)$'
}
$files = @(git -C $source -c core.quotepath=false ls-files --cached --others --exclude-standard)
if ($LASTEXITCODE) { throw 'Git inventory failed.' }
$program = @($files | Where-Object {
    (Test-ProgramFile $_) -and ($_ -notlike 'packages/UMAD-*' -or $_ -eq $package) -and
    (Test-Path -LiteralPath (Join-Path $source $_) -PathType Leaf)
})
foreach ($name in @('app.mjs','index.html','Start.cmd','trusted-packages.json','plugins/UMAD/index.mjs',$package)) {
    if ($name -notin $program) { throw "Missing program file: $name" }
}
$stage = Join-Path $parent ('.wh-sync-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    foreach ($name in ($program + @('tools/build-launcher.ps1','tools/Launcher.cs'))) {
        $src = Join-Path $source $name
        Assert-PlainPath $src
        $dst = Join-Path $stage $name
        [IO.Directory]::CreateDirectory((Split-Path -Parent $dst)) | Out-Null
        Copy-Item -LiteralPath $src -Destination $dst
    }
    # Reuse an unchanged launcher even when the tray process has the executable open.
    $launcherRecord = "$target/.wh-launcher.json"
    $launcherInputs = @('tools/Launcher.cs','tools/build-launcher.ps1','assets/whathappen_icon.ico') |
        ForEach-Object { (Get-FileHash -LiteralPath "$stage/$_").Hash }
    $reuse = $false
    if ((Test-Path -LiteralPath $launcherRecord) -and (Test-Path -LiteralPath "$target/WhatHappen.exe")) {
        Assert-PlainPath $launcherRecord
        Assert-PlainPath "$target/WhatHappen.exe"
        $saved = Get-Content -LiteralPath $launcherRecord -Raw | ConvertFrom-Json
        $reuse = ($saved.inputs -eq ($launcherInputs -join '-')) -and
            ($saved.output -eq (Get-FileHash -LiteralPath "$target/WhatHappen.exe").Hash)
    }
    if ($reuse) { Copy-Item -LiteralPath "$target/WhatHappen.exe" -Destination $stage }
    else { & "$stage/tools/build-launcher.ps1" }
    $launcher = @{ inputs=($launcherInputs -join '-'); output=(Get-FileHash -LiteralPath "$stage/WhatHappen.exe").Hash }

    $program = @('WhatHappen.exe') + $program
    $runtime = @{ 'node.exe'='F5109DC868EC38703AD8F305E0ACEECE717CB60D4889873F434017AF4E96CCCB'
                  'LICENSE.txt'='8E603AA87C70D36E497004F0DEC63111511CB61B7D65ACE12E10EA791599286C' }
    [IO.Directory]::CreateDirectory("$stage/runtime") | Out-Null
    foreach ($name in $runtime.Keys) {
        $dst = "$stage/runtime/$name"
        if (Test-Path -LiteralPath "$target/runtime/$name") {
            Copy-Item -LiteralPath "$target/runtime/$name" -Destination $dst
        } else {
            $zip = [IO.Compression.ZipFile]::OpenRead("$parent/WhatHappen-Releases/2.0.0/WhatHappen-2.0.0-UMAD-win-x64.zip")
            try {
                [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry("WhatHappen/runtime/$name"),$dst)
            } finally { $zip.Dispose() }
        }
        if ((Get-FileHash -LiteralPath $dst).Hash -ne $runtime[$name]) { throw "Unexpected runtime: $name" }
        $program += "runtime/$name"
    }
    Push-Location $stage
    try {
        @'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {sha,unpack} from './whp.mjs'
process.env.RAIDSCOPE_STATE = process.env.RAIDSCOPE_CONNECTOR_DIR = process.cwd()
delete process.env.WH_BASE_ONLY
const {pluginFor} = await import('./plugins.mjs')
const plugin = pluginFor('umad')
assert.equal(plugin.id,'umad')
const bytes = fs.readFileSync(process.argv[2])
assert.equal(JSON.parse(fs.readFileSync('trusted-packages.json'))[sha(bytes)],plugin.id)
const entries = unpack(bytes)
for (const [file,data] of entries) assert.ok(data.equals(fs.readFileSync('plugins/UMAD/'+file)),file)
for (const f of fs.readdirSync('plugins/UMAD',{recursive:true}))
  if (fs.statSync('plugins/UMAD/'+f).isFile()) assert.ok(entries.has(f.replaceAll('\\','/')),f)
'@ | & "$stage/runtime/node.exe" --input-type=module - $package
        if ($LASTEXITCODE) { throw 'Check plugin package, version and trusted digest.' }
    } finally { Pop-Location }
    [IO.Directory]::CreateDirectory($target) | Out-Null
    $inventory = "$target/.wh-program.json"
    $old = @()
    if (Test-Path -LiteralPath $inventory) {
        Assert-PlainPath $inventory
        $old = @(Get-Content -LiteralPath $inventory -Raw | ConvertFrom-Json)
    }
    # Previously deployed phase shortcuts can be removed only from an existing managed inventory.
    $retired = @('tools/FFLogs-P3.cmd','tools/FFLogs-P4.cmd')
    foreach ($name in ($program + $old)) {
        if ($name -notin @('WhatHappen.exe','runtime/LICENSE.txt','runtime/node.exe') -and
            $name -notin $retired -and !(Test-ProgramFile $name)) { throw 'Unsafe program inventory.' }
        $path = $target
        foreach ($part in $name.Split('/')) {
            $path = Join-Path $path $part
            if (Test-Path -LiteralPath $path) { Assert-PlainPath $path }
        }
    }
    $changed = 0
    foreach ($name in $program) {
        $src = Join-Path $stage $name
        $dst = Join-Path $target $name
        $hash = (Get-FileHash -LiteralPath $src).Hash
        if ((Test-Path -LiteralPath $dst -PathType Leaf) -and (Get-FileHash -LiteralPath $dst).Hash -eq $hash) { continue }
        [IO.Directory]::CreateDirectory((Split-Path -Parent $dst)) | Out-Null
        [IO.File]::Move($src,$dst,$true)
        if ((Get-FileHash -LiteralPath $dst).Hash -ne $hash) { throw "Copy mismatch: $name" }
        $changed++
    }
    foreach ($name in $old) {
        if ($name -notin $program -and ($name -in $retired -or (Test-ProgramFile $name))) {
            $path = [IO.Path]::GetFullPath((Join-Path $target $name))
            if (!$path.StartsWith($target+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid destination.' }
            if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
        }
    }
    [IO.File]::WriteAllText("$stage/launcher.json",($launcher | ConvertTo-Json))
    [IO.File]::Move("$stage/launcher.json",$launcherRecord,$true)
    [IO.File]::WriteAllText("$stage/inventory.json",($program | ConvertTo-Json))
    [IO.File]::Move("$stage/inventory.json",$inventory,$true)
    Write-Output "Verified $($program.Count) files, updated $changed. UMAD $version -> $target"
} finally {
    if ((Resolve-Path -LiteralPath $stage).Path -eq $stage -and (Split-Path -Parent $stage) -eq $parent -and
        (Split-Path -Leaf $stage) -match '^\.wh-sync-[0-9a-f-]{36}$') {
        Remove-Item -LiteralPath $stage -Recurse -Force
    }
}
