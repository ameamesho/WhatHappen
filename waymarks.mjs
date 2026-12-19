import fs from 'node:fs'
import path from 'node:path'
import { randomUUID, createHash } from 'node:crypto'

// World X/Y in ACT order A B C D 1 2 3 4.
import { pluginFor } from './plugins.mjs'
function fileFor(p) {
  const zone = p.mod === 'generic' ? 'zone-' + (p.zone.id || p.zone.name) : p.mod
  const id = createHash('sha256').update(zone).digest('hex').slice(0, 20)
  return path.join(
    process.env.RAIDSCOPE_STATE || path.join(import.meta.dirname, 'state'),
    'waymarks',
    id + '.json',
  )
}
function validate(points) {
  if (
    !Array.isArray(points) ||
    points.length !== 8 ||
    !points.some(Boolean) ||
    !points.every(
      (v) =>
        v === null ||
        (Array.isArray(v) &&
          v.length === 2 &&
          v.every((n) => Number.isFinite(n) && Math.abs(n) <= 10000)),
    )
  )
    throw Error('标点坐标无效')
}
export function getWaymarks(p, share = false) {
  const built = (pluginFor(p.mod).presets || []).map((g) => ({ ...g, builtin: true }))
  let mode = 'auto',
    selected = 0,
    groups = built
  try {
    const v = JSON.parse(fs.readFileSync(fileFor(p), 'utf8'))
    if (!Array.isArray(v.custom) || v.custom.length > 40) throw Error()
    for (const g of v.custom) {
      validate(g.points)
      if (typeof g.name !== 'string') throw Error()
    }
    groups = built.concat(v.custom)
    if (groups[v.selected]) selected = v.selected
    if (['auto', 'log', 'only'].includes(v.mode)) mode = v.mode
  } catch {}
  if (share) {
    // Personal group names and unused sets stay on the owner's computer.
    const active = groups[selected]
    if (active && !active.builtin && mode !== 'log')
      return {
        mode,
        selected: built.length,
        groups: [...built, { name: '自定义标点', points: active.points }],
      }
    groups = built
  }
  return { mode, selected: groups[selected] ? selected : 0, groups }
}
export function saveWaymarks(p, { mode, selected, name, points, remove }) {
  const { groups } = getWaymarks(p)
  if (!['auto', 'log', 'only'].includes(mode)) throw Error('模式无效')
  if (remove) {
    if (!groups[selected] || groups[selected].builtin) throw Error('不能删除预设')
    groups.splice(selected, 1)
    selected = 0
    mode = 'auto'
  } else if (points) {
    validate(points)
    if (typeof name !== 'string' || !name.trim() || name.length > 32) throw Error('请填写组名')
    name = name.trim()
    const i = groups.findIndex((g) => g.name === name)
    if (i >= 0 && groups[i].builtin) throw Error('请另取组名')
    selected = i < 0 ? groups.length : i
    groups[selected] = { name, points }
  }
  if (
    !Number.isInteger(selected) ||
    selected < 0 ||
    selected >= Math.max(groups.length, 1) ||
    (!groups.length && mode === 'only')
  )
    throw Error('请选择标点组')
  const custom = groups.filter((g) => !g.builtin)
  if (custom.length > 40) throw Error('最多保存 40 组')
  const file = fileFor(p),
    tmp = file + '.' + randomUUID()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(tmp, JSON.stringify({ mode, selected, custom }))
  fs.renameSync(tmp, file)
  return getWaymarks(p)
}
