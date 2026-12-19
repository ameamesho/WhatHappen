import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'

const root = import.meta.dirname
const stateDir = () => path.resolve(process.env.RAIDSCOPE_STATE || path.join(root, 'state'))
const settingsFile = () => path.join(stateDir(), 'app-settings.json')

let cachedDocumentsDir = null
export function defaultExportDir() {
  if (cachedDocumentsDir) return cachedDocumentsDir
  if (process.platform === 'win32') {
    const ps = path.join(
      process.env.SystemRoot || 'C:/Windows',
      'System32/WindowsPowerShell/v1.0/powershell.exe',
    )
    const r = spawnSync(
      ps,
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Environment]::GetFolderPath("MyDocuments")',
      ],
      { windowsHide: true, timeout: 3000, encoding: 'utf8' },
    )
    const out = (r.stdout || '').replace(/^\uFEFF/, '').trim()
    if (out && path.isAbsolute(out)) {
      cachedDocumentsDir = path.normalize(out)
      return cachedDocumentsDir
    }
  }
  cachedDocumentsDir = path.join(os.homedir(), 'Documents')
  return cachedDocumentsDir
}

export function defaultCacheDir() {
  return path.join(root, 'renders')
}

export function validateWritableDirectory(raw, label) {
  const input =
    typeof raw === 'string'
      ? raw
          .trim()
          .replace(/^"(.+)"$/, '$1')
          .trim()
      : ''
  if (!path.isAbsolute(input) || (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(input)))
    throw Error('请填写' + label + '的完整本机路径')
  const dir = path.normalize(input)
  try {
    if (fs.existsSync(dir)) {
      if (!fs.statSync(dir).isDirectory()) throw Error('notdir')
    } else {
      fs.mkdirSync(dir, { recursive: true })
    }
  } catch (e) {
    if (e.message === 'notdir') throw Error(label + '不能指向单个文件，请选择文件夹')
    throw Error('无法访问或创建' + label + '，请检查路径与写入权限')
  }
  return dir
}

export function readSettings() {
  let saved = {}
  try {
    saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf8').replace(/^\uFEFF/, ''))
  } catch {}
  return {
    initialized: saved.initialized === true,
    exportDir:
      typeof saved.exportDir === 'string' && path.isAbsolute(saved.exportDir)
        ? path.normalize(saved.exportDir)
        : defaultExportDir(),
    cacheDir:
      typeof saved.cacheDir === 'string' && path.isAbsolute(saved.cacheDir)
        ? path.normalize(saved.cacheDir)
        : defaultCacheDir(),
    theme: saved.theme === 'light' ? 'light' : 'dark',
    language: 'zh-CN',
    closeBehavior: ['ask', 'tray', 'exit'].includes(saved.closeBehavior) ? saved.closeBehavior : 'ask',
  }
}

export function updateSettings(patch = {}) {
  const cur = readSettings()
  const next = { ...cur }
  if (patch.initialized != null) next.initialized = patch.initialized === true
  if (patch.exportDir != null) {
    next.exportDir = patch.exportDir === ''
      ? defaultExportDir()
      : validateWritableDirectory(patch.exportDir, '导出目录')
  }
  if (patch.cacheDir != null) {
    next.cacheDir = patch.cacheDir === ''
      ? defaultCacheDir()
      : validateWritableDirectory(patch.cacheDir, '缓存目录')
  }
  if (patch.theme != null) {
    if (patch.theme !== 'dark' && patch.theme !== 'light') throw Error('不支持的主题模式')
    next.theme = patch.theme
  }
  if (patch.language != null) {
    if (patch.language !== 'zh-CN') throw Error('当前仅支持简体中文，其他语言暂为占位项')
    next.language = 'zh-CN'
  }
  if (patch.closeBehavior != null) {
    if (!['ask', 'tray', 'exit'].includes(patch.closeBehavior)) throw Error('不支持的关闭行为选项')
    next.closeBehavior = patch.closeBehavior
  }
  const file = settingsFile()
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', 'utf8')
    fs.renameSync(temp, file)
  } catch {
    fs.rmSync(temp, { force: true })
    throw Error('无法保存设置，请检查 state 目录写入权限')
  }
  return next
}

let activePicker = null
export function pickFolder(initialDir = '', title = '选择文件夹') {
  if (process.platform !== 'win32') return Promise.reject(Error('仅 Windows 支持原生文件夹选择'))
  if (activePicker) {
    try {
      activePicker.kill()
    } catch {}
    activePicker = null
  }
  const safeTitle = String(title || '选择文件夹')
  const safeInit = typeof initialDir === 'string' && fs.existsSync(initialDir) ? initialDir : ''
  const launcher = path.join(root, 'WhatHappen.exe')
  const useLauncher = fs.existsSync(launcher)
  let cmd, cmdArgs, options
  if (useLauncher) {
    cmd = launcher
    cmdArgs = safeInit ? ['--pick-folder', safeTitle, safeInit] : ['--pick-folder', safeTitle]
    options = { stdio: ['ignore', 'pipe', 'pipe'] }
  } else {
    cmd = path.join(
      process.env.SystemRoot || 'C:/Windows',
      'System32/WindowsPowerShell/v1.0/powershell.exe',
    )
    const script = [
      '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
      'Add-Type -AssemblyName System.Windows.Forms',
      'Add-Type -AssemblyName System.Drawing',
      '[System.Windows.Forms.Application]::EnableVisualStyles()',
      '$asm = [System.Windows.Forms.FileDialog].Assembly',
      '$flags = [Reflection.BindingFlags]"Instance,NonPublic,Public"',
      '$owner = New-Object System.Windows.Forms.Form',
      '$owner.Text = $env:WH_PICK_TITLE',
      '$owner.TopMost = $true',
      '$owner.ShowInTaskbar = $true',
      '$owner.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None',
      '$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen',
      '$owner.Opacity = 0',
      '$owner.Size = New-Object System.Drawing.Size(1, 1)',
      '$ofd = New-Object System.Windows.Forms.OpenFileDialog',
      '$ofd.Title = $env:WH_PICK_TITLE',
      '$ofd.AutoUpgradeEnabled = $true',
      'if ($env:WH_PICK_INIT -and (Test-Path -LiteralPath $env:WH_PICK_INIT -PathType Container)) { $ofd.InitialDirectory = $env:WH_PICK_INIT }',
      'try {',
      '  $vista = [System.Windows.Forms.OpenFileDialog].GetMethod("CreateVistaDialog", $flags).Invoke($ofd, @())',
      '  [System.Windows.Forms.FileDialog].GetMethod("OnBeforeVistaDialog", $flags).Invoke($ofd, @($vista))',
      '  $iDlg = $asm.GetType("System.Windows.Forms.FileDialogNative+IFileDialog")',
      '  $iItem = $asm.GetType("System.Windows.Forms.FileDialogNative+IShellItem")',
      '  $fosType = $asm.GetType("System.Windows.Forms.FileDialogNative+FOS")',
      '  $sigdnType = $asm.GetType("System.Windows.Forms.FileDialogNative+SIGDN")',
      '  $getArgs = [object[]]@($null)',
      '  $iDlg.GetMethod("GetOptions").Invoke($vista, $getArgs) | Out-Null',
      '  $opts = ([uint32]$getArgs[0]) -bor 0x20 -bor 0x40',
      '  $iDlg.GetMethod("SetOptions").Invoke($vista, [object[]]@([Enum]::ToObject($fosType, $opts))) | Out-Null',
      '  $owner.Show()',
      '  $owner.Activate()',
      '  $hr = $iDlg.GetMethod("Show").Invoke($vista, [object[]]@($owner.Handle))',
      '  if ($hr -eq 0) {',
      '    $resArgs = [object[]]@($null)',
      '    $iDlg.GetMethod("GetResult").Invoke($vista, $resArgs) | Out-Null',
      '    if ($resArgs[0]) {',
      '      $nameArgs = [object[]]@([Enum]::Parse($sigdnType, "SIGDN_FILESYSPATH"), $null)',
      '      $iItem.GetMethod("GetDisplayName").Invoke($resArgs[0], $nameArgs) | Out-Null',
      '      if ($nameArgs[1]) { [Console]::Write($nameArgs[1]) }',
      '    }',
      '  }',
      '} finally {',
      '  $ofd.Dispose()',
      '  $owner.Close()',
      '  $owner.Dispose()',
      '}',
    ].join('\n')
    const encoded = Buffer.from(script, 'utf16le').toString('base64')
    cmdArgs = ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', encoded]
    options = {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, WH_PICK_TITLE: safeTitle, WH_PICK_INIT: safeInit },
    }
  }
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, options)
    activePicker = child
    let out = '',
      err = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      out += chunk
    })
    child.stderr.on('data', (chunk) => {
      err += chunk
    })
    child.on('error', () => {
      if (activePicker === child) activePicker = null
      reject(Error('无法打开系统文件夹选择窗口'))
    })
    child.on('close', (code, signal) => {
      if (activePicker === child) activePicker = null
      if (signal) return resolve(null)
      if (code !== 0) return reject(Error(err.trim() || '打开文件夹选择窗口失败'))
      const picked = out.replace(/^\uFEFF/, '').trim()
      resolve(picked || null)
    })
  })
}

export function openInExplorer(targetPath) {
  if (process.platform !== 'win32') return
  const dir = typeof targetPath === 'string' && path.isAbsolute(targetPath) ? path.normalize(targetPath) : ''
  if (!dir || !fs.existsSync(dir)) throw Error('目标路径不存在')
  const stat = fs.statSync(dir)
  const args = stat.isDirectory() ? [dir] : ['/select,', dir]
  spawn('explorer.exe', args, { detached: true, stdio: 'ignore' }).unref()
}
