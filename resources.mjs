import { pluginFor } from './plugins.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { jobs } from './core.mjs'
import { openGame } from './game-icons.mjs'

const root = import.meta.dirname
const settings = path.resolve(
  process.env.RAIDSCOPE_STATE || path.join(root, 'state'),
  'game-directory.json',
)
let game,
  source,
  lastCheck = 0,
  info = {},
  failed = 0
const imagesById = new Map()

function resolveGame(raw) {
  if (typeof raw !== 'string') return
  const input = raw.trim().replace(/^"|"$/g, '')
  if (!path.isAbsolute(input) || /^[/\\]{2}/.test(input)) return
  let dir = path.resolve(input)
  if (/^(sqpack|ffxiv(_dx11)?\.exe)$/i.test(path.basename(dir))) dir = path.dirname(dir)
  for (const candidate of [dir, path.join(dir, 'game')]) {
    if (
      ['06', '0a'].every((k) =>
        ['index2', 'dat0'].every((ext) =>
          fs.existsSync(path.join(candidate, 'sqpack', 'ffxiv', k + '0000.win32.' + ext)),
        ),
      )
    )
      return candidate
  }
}
function detectGame() {
  const parent = path.dirname(root)
  if (process.platform === 'win32') {
    const ps = path.join(
      process.env.SystemRoot || 'C:/Windows',
      'System32/WindowsPowerShell/v1.0/powershell.exe',
    )
    const result = spawnSync(
      ps,
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding=[Text.Encoding]::UTF8;Get-Process ffxiv_dx11,ffxiv -ErrorAction SilentlyContinue | ForEach-Object { $_.Path }',
      ],
      { windowsHide: true, timeout: 2200, encoding: 'utf8' },
    )
    for (const item of (result.stdout || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const dir = resolveGame(item)
      if (dir) return dir
    }
  }
  const bases = new Set([parent, root])
  const nearby = resolveGame(path.join(parent, '最终幻想XIV'))
  if (nearby) return nearby
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const drive = letter + ':/'
    if (process.platform !== 'win32' || !fs.existsSync(drive)) continue
    for (const sub of [
      '',
      'Games',
      'Game',
      'FF14',
      'FFXIV',
      '盛趣游戏',
      'WeGameApps',
      'Program Files (x86)/SquareEnix',
      'SteamLibrary/steamapps/common',
      'Program Files (x86)/Steam/steamapps/common',
    ])
      bases.add(path.join(drive, sub))
  }
  for (const base of bases) {
    for (const name of ['最终幻想XIV', '最终幻想14', 'FINAL FANTASY XIV Online', '']) {
      const dir = resolveGame(path.join(base, name))
      if (dir) return dir
    }
  }
}
function saved() {
  try {
    return JSON.parse(fs.readFileSync(settings, 'utf8')).directory
  } catch {}
}
function setGame(dir, data, kind, message) {
  source = dir
  game = data
  imagesById.clear()
  failed = 0
  info = { path: dir || '', kind, ready: !!data, message, locked: !!process.env.RAIDSCOPE_GAME }
}
export function configureGame(raw, auto) {
  if (process.env.RAIDSCOPE_GAME) throw Error('请先取消 RAIDSCOPE_GAME 环境变量')
  const dir = auto ? detectGame() : resolveGame(raw)
  if (!dir)
    throw Error(
      auto
        ? '未找到游戏，请先启动 FF14 或手动填写路径'
        : '未找到游戏资源，请填写客户端根目录或其中的 game 文件夹',
    )
  let data
  try {
    data = openGame(dir)
  } catch {
    throw Error('无法读取游戏资源，请检查游戏版本、文件完整性和读取权限')
  }
  fs.mkdirSync(path.dirname(settings), { recursive: true })
  if (auto) fs.rmSync(settings, { force: true })
  else fs.writeFileSync(settings, JSON.stringify({ directory: dir }))
  lastCheck = Date.now()
  setGame(dir, data, auto ? '自动检测' : '手动指定', '图标已就绪')
}
export function prepare() {
  if (process.env.RAIDSCOPE_RESOURCES === 'off') return
  if (Date.now() - lastCheck < 1500) return
  lastCheck = Date.now()
  const manual = saved(),
    requested = process.env.RAIDSCOPE_GAME || manual
  const kind = process.env.RAIDSCOPE_GAME ? '环境变量' : manual ? '手动指定' : '自动检测'
  if (info.kind === kind && (!requested || source === requested || info.path === requested)) return
  const dir = requested ? resolveGame(requested) : detectGame()
  if (!dir) return setGame(requested, null, kind, '未找到客户端，暂用文字图标')
  try {
    setGame(dir, openGame(dir), kind, '图标已就绪')
  } catch {
    setGame(dir, null, kind, '读取失败，请检查游戏版本或重新指定目录')
  }
}
export function gameInfo() {
  return failed ? { ...info, message: '部分图标缺失，请检查客户端版本' } : info
}
export function localStatusNames() {
  prepare()
  return game?.names || {}
}
function cachedIcon(n, high = true) {
  if (!game || !n) return
  const key = n + '-' + high
  if (!imagesById.has(key)) {
    let image
    try {
      image = game.icon(n, high)
    } catch {}
    if (!image) failed++
    imagesById.set(key, image ? 'data:image/png;base64,' + image.toString('base64') : undefined)
  }
  return imagesById.get(key)
}
const url = (file) =>
  'data:image/' +
  (file.endsWith('.svg')
    ? 'svg+xml'
    : file.endsWith('.webp')
      ? 'webp'
      : /\.jpe?g$/i.test(file)
        ? 'jpeg'
        : 'png') +
  ';base64,' +
  fs.readFileSync(file).toString('base64')
const EXTS = ['.webp', '.png', '.jpg', '.jpeg', '.svg']
export function assets(p) {
  const maps = {},
    images = {},
    id = /^[0-9a-f]+$/i.test(p.zone.id) ? p.zone.id : 'generic'
  const name = p.zone.name.replace(/[^\p{L}\p{N} _-]/gu, '')
  const plugin = pluginFor(p.mod)
  const mapsRoot = path.join(plugin.root || root, 'maps')
  const files = fs.readdirSync(mapsRoot)
  const zoneDir = name ? path.join(mapsRoot, name) : ''
  const zoneFiles = zoneDir && fs.existsSync(zoneDir) ? fs.readdirSync(zoneDir) : []
  const findIn = (dir, list, stems) => {
    for (const s of stems)
      for (const ext of EXTS) {
        if (list.includes(s + ext)) return path.join(dir, s + ext)
      }
    return null
  }
  const fallbackMap = path.join(mapsRoot, (plugin.root ? plugin.id : 'generic') + '.svg')
  if (p.arenas?.length) {
    for (const [, key] of p.arenas) {
      if (maps[key]) continue
      const found =
        findIn(zoneDir, zoneFiles, [key]) ||
        findIn(mapsRoot, files, [name + '-' + key, id + '-' + key, p.mod + '-' + key, key])
      maps[key] = url(found || fallbackMap)
    }
  }
  if (!Object.keys(maps).length) {
    for (const [, phase] of p.phases) {
      const found =
        findIn(zoneDir, zoneFiles, [
          'P' + phase,
          'P' + String(phase).padStart(2, '0'),
          'default',
          name,
        ]) ||
        findIn(mapsRoot, files, [
          name + '-P' + phase,
          id + '-P' + phase,
          p.mod + '-P' + phase,
          name + '-P' + String(phase).padStart(2, '0'),
          name,
          id,
        ])
      maps[phase] = url(found || fallbackMap)
    }
  }
  prepare()
  const jobIcons = {}
  for (const a of p.party) {
    for (const b of a.buffs) {
      const id = b[3].split('-')[0]
      const icon = cachedIcon(game?.icons[id], false)
      if (icon) images[id] = icon
    }
    const job = jobs.indexOf(a.job)
    const icon = job > 0 && cachedIcon(62100 + job)
    if (icon) jobIcons[a.job] = icon
  }
  const signIcons = {}
  const needed = new Set(p.signs?.map((s) => s.n))
  plugin.icons?.(p, needed, (key, filename) => {
    const file = path.join(plugin.root, 'assets', filename)
    if (!signIcons[key] && fs.existsSync(file)) signIcons[key] = url(file)
  })
  for (const key of needed) {
    const icon = cachedIcon(game?.signs[key])
    if (icon) signIcons[key] = icon
  }
  const actionIcons = {}
  for (const m of p.moves || []) {
    const icon = cachedIcon(game?.actions[m.skill])
    if (icon) actionIcons[m.skill] = icon
  }
  return {
    maps,
    images,
    jobIcons,
    signIcons,
    actionIcons,
    ring: url(path.join(root, 'assets', 'target-ring.png')),
  }
}
