import fs from 'node:fs'
import path from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { Engine } from './core.mjs'
import { randomUUID } from 'node:crypto'
const settings = path.resolve(
  process.env.RAIDSCOPE_STATE || path.join(import.meta.dirname, 'state'),
  'log-directory.json',
)
const parent = path.resolve(import.meta.dirname, '..')
const fallback = path.join(parent, 'ACT.DieMoe', 'FFXIVLogs')
export function candidates() {
  const dirs = [fallback, path.join(parent, 'FFXIVLogs'), path.join(parent, 'ACT', 'FFXIVLogs')]
  if (process.env.APPDATA)
    dirs.push(path.join(process.env.APPDATA, 'Advanced Combat Tracker', 'FFXIVLogs'))
  const roots = new Set([
    path.parse(parent).root,
    process.env.SystemDrive && process.env.SystemDrive + '/',
  ])
  for (const drive of roots)
    if (drive && !drive.startsWith('\\\\')) {
      for (const game of ['FF14', 'FFXIV', ''])
        for (const act of ['ACT.DieMoe', 'ACT']) dirs.push(path.join(drive, game, act, 'FFXIVLogs'))
    }
  return [...new Set(dirs)]
}
export function detectDirectory(dirs = candidates()) {
  let newest = -Infinity,
    found,
    empty
  for (const dir of dirs) {
    try {
      if (!fs.statSync(dir).isDirectory()) continue
      const file = latest(dir)
      if (!file) {
        empty ??= dir
        continue
      }
      const time = fs.statSync(file).mtimeMs
      if (time > newest) {
        newest = time
        found = dir
      }
    } catch {}
  }
  return found || empty
}
export function resolveInput(explicit) {
  if (explicit) return { input: explicit, kind: '启动参数' }
  if (process.env.RAIDSCOPE_LOGS) return { input: process.env.RAIDSCOPE_LOGS, kind: '环境变量' }
  try {
    const saved = JSON.parse(fs.readFileSync(settings, 'utf8'))
    if (typeof saved.directory === 'string' && path.isAbsolute(saved.directory))
      return { input: saved.directory, kind: '手动指定' }
  } catch {}
  return { input: '', kind: '未配置' }
}
export function validateDirectory(raw) {
  const input =
    typeof raw === 'string'
      ? raw
          .trim()
          .replace(/^"(.+)"$/, '$1')
          .trim()
      : ''
  if (!path.isAbsolute(input) || (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(input)))
    throw Error('请填写本机文件夹的完整路径')
  const dir = path.normalize(input)
  try {
    if (!fs.statSync(dir).isDirectory()) throw Error('file')
    const files = fs.readdirSync(dir, { withFileTypes: true })
    if (files.length && !files.some((f) => f.isFile() && /^Network_.*\.log$/i.test(f.name)))
      throw Error('missing')
  } catch (e) {
    if (e.message === 'file') throw Error('请选择日志文件夹。单个文件请使用「解析日志」')
    if (e.message === 'missing') throw Error('没有找到 Network_*.log，请检查是否选中了 FFXIVLogs 文件夹')
    throw Error('文件夹不存在或不可读取，请检查路径和权限')
  }
  return dir
}
export function saveDirectory(directory) {
  const temp = settings + '.' + randomUUID() + '.tmp'
  try {
    if (!directory) {
      fs.rmSync(settings, { force: true })
      return
    }
    fs.mkdirSync(path.dirname(settings), { recursive: true })
    fs.writeFileSync(temp, JSON.stringify({ directory }), 'utf8')
    fs.renameSync(temp, settings)
  } catch {
    fs.rmSync(temp, { force: true })
    throw Error('无法保存日志目录，请检查 state 文件夹写入权限')
  }
}
export const defaultInput = resolveInput()
export const defaultPath = defaultInput.input
export function latest(input) {
  if (!fs.statSync(input).isDirectory()) return input
  return fs
    .readdirSync(input, { withFileTypes: true })
    .filter((d) => d.isFile() && /^Network_.*\.log$/i.test(d.name))
    .map((d) => path.join(input, d.name))
    .map((file) => ({ file, stat: fs.statSync(file, { throwIfNoEntry: false }) }))
    .filter((x) => x.stat?.size)
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)[0]?.file
}
export class Source {
  constructor(input = defaultPath, onDone = () => {}) {
    this.input = input
    this.onDone = onDone
    this.engine = new Engine()
    this.generation = 0
  }
  read() {
    const file = latest(this.input)
    if (!file) return
    const stat = fs.statSync(file)
    if (this.file !== file || stat.size < this.offset || this.birth !== stat.birthtimeMs) {
      const old = this.engine
      const rollover = this.file !== file
      this.switching = Boolean(this.file)
      this.file = file
      this.offset = 0
      this.decoder = new StringDecoder('utf8')
      this.tail = ''
      this.birth = stat.birthtimeMs
      this.generation++
      this.engine = new Engine((p) => this.onDone(p))
      // ACT can roll over during combat. Keep context only for a recent continuation.
      this.previous = rollover && old.clock ? old : null
    }
    if (stat.size <= this.offset) return
    const fd = fs.openSync(file, 'r'),
      buf = Buffer.allocUnsafe(1024 * 1024)
    try {
      while (this.offset < stat.size) {
        const n = fs.readSync(fd, buf, 0, Math.min(buf.length, stat.size - this.offset), this.offset)
        if (!n) break
        this.offset += n
        const lines = (this.tail + this.decoder.write(buf.subarray(0, n))).split(/\r?\n/)
        this.tail = lines.pop()
        for (const line of lines) {
          if (this.previous) {
            const t = Date.parse(line.split('|', 2)[1])
            if (Number.isFinite(t)) {
              const gap = t - this.previous.clock
              if (gap >= 0 && gap < 30000) this.engine = this.previous
              this.previous = null
            }
          }
          this.engine.line(line)
        }
      }
    } finally {
      fs.closeSync(fd)
      this.switching = false
    }
  }
}
