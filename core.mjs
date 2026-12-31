import { getWaymarks } from './waymarks.mjs'
import { modules, pluginFor, generic } from './plugins.mjs'
import { recordHealth, endHealth } from './boss-health.mjs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { assignments } from './roles.mjs'
// Anchor to the first loss in the final chain, not an unrelated death earlier in the pull.
export function selectSnapshot(p, events) {
  let death = p.deaths.at(-1)
  const wipe = p.outcome === '团灭'
  const phaseStart = p.phases?.at(-1)?.[0] ?? p.start
  if (wipe && death && p.end - death.t <= 20000) {
    for (let i = p.deaths.length - 2; i >= 0; i--) {
      const d = p.deaths[i]
      // A lone survivor sometimes waits before jumping off after the party has wiped.
      const cleanup = i === p.deaths.length - 2 && death.detail === '环境伤害' &&
        p.deaths.filter(v => v.t >= d.t - 12000 && v.t <= d.t).length >= 4
      if (death.t - d.t > (cleanup ? 20000 : 13000) || p.end - d.t > 45000 || d.t < phaseStart) break
      death = d
    }
  }
  const anchor = wipe && death && death.t >= phaseStart && p.end - death.t <= 45000 ? death.t : p.end
  const before = events.filter(e => e.t >= phaseStart && e.t <= anchor + 300 &&
    !e.death && !e.phase && !e.clear && !e.afterDeath && !e.afterBurst)
  const near = before.filter(e => e.t >= anchor - 7500)
  const focus = pluginFor(p.mod).focus?.({ p, events, near, before, anchor }) ??
    (near.findLast(e => e.warn) || near.at(-1))
  return { focus, death }
}
export function recorded(p) {
  return p.archive ? gunzipSync(p.archive).toString().split('\n') : p.raw || []
}
export { modules }
export const jobs =
  '- 剑 格 斧 枪 弓 幻 咒 木 锻 甲 雕 革 裁 炼 烹 采 园 渔 骑 僧 战 龙 诗 白 黑 秘 召 学 双 忍 机 暗 星 盘 赤 青 绝 舞 镰 贤 蝰 绘'.split(
    ' ',
  )
// Active self-displacement skills across all jobs (icon shown on caster's head for 2s).
export const SELF_MOVE_SKILLS = new Set([
  '404D', // 调停 (骑)
  '1CDA', // 猛攻 (战)
  '903E', // 暗影步 (暗)
  '9046', // 弹道 (绝)
  '9090', // 以太变移 (白)
  '5EE7', // 神翼 (贤)
  '64A2', // 轻身步法 (僧)
  '9057', // 龙翼滑翔 (龙)
  '5E',   // 回避跳跃 (龙)
  '60',   // 龙炎冲 (龙)
  '8D6',  // 缩地 (忍)
  '64B1', // 月影雷兽爪 (忍)
  '1D44', // 必杀剑·晓天 (盘)
  '1D45', // 必杀剑·夜天 (盘)
  '5F51', // 地狱入境 (镰)
  '5F52', // 地狱出境 (镰)
  '5F53', // 回退 (镰)
  '8756', // 蛇行 (蝰)
  '70',   // 后跃射击 (诗)
  '3E8A', // 前冲步 (舞)
  '9B',   // 以太步 (黑)
  '1CFB', // 魔纹步 (黑)
  '64EB', // 深红旋风 (召)
  '1D52', // 短兵相接 (赤)
  '1D5B', // 移转 (赤)
  '877C', // 速涂 (绘)
])
// Pull / Raise skills (icon shown on target's head for 2s).
export const TARGET_MOVE_SKILLS = new Set([
  '1D93', // 营救
  '7D',   // 复活 (白)
  'AD',   // 复生 (学/召)
  'E13',  // 生辰 (星)
  '5EDF', // 复苏 (贤)
  '1D63', // 赤复活 (赤)
])
const normHex = (s) => String(s || '').toUpperCase().replace(/^0+/, '')
const hasKnockbackFlag = (x) => {
  for (let i = 8; i <= 22; i += 2) {
    if (!x[i] || x[i] === '0') continue
    const et = parseInt(x[i], 16) & 0xff
    if (et === 0x1f || et === 0x20 || et === 0x21 || et === 0x22 || et === 0x25 || et === 0x26) return true
  }
  return false
}
function upperTime(rows, t) {
  let i = 0,
    j = rows.length
  while (i < j) {
    const m = (i + j) >> 1
    if (rows[m][0] <= t) i = m + 1
    else j = m
  }
  return i
}
function posAt(track, t) {
  if (!track.length) return null
  const i = upperTime(track, t)
  const v = track[i - 1],
    n = track[i]
  if (!v) return n ? [n[1], n[2]] : null
  if (!n || n[0] - v[0] > 1200 || Math.hypot(n[1] - v[1], n[2] - v[2]) > 9) return [v[1], v[2]]
  const r = (t - v[0]) / (n[0] - v[0] || 1)
  return [v[1] + r * (n[1] - v[1]), v[2] + r * (n[2] - v[2])]
}
// Display only. Raw sources: 0 network, 1 memory, 2 mechanic hit,
// 3 stats without a position, 4 pit trigger (memory often leads by ~400ms).
// Near a hit, blend toward the network timeline instead of snapping back to
// a memory sample that may already show the end of the movement.
function alignImpacts(raw, track) {
  if (!raw.some(v => v[7] === 2 || v[7] === 4)) return
  const hits = new Map()
  const packets = new Map()
  for (const v of raw) {
    if (v[7] === 4 || (v[7] === 2 && hits.get(v[0])?.[7] !== 4)) hits.set(v[0], v)
    if (v[7] !== 1 && v[7] !== 3) packets.set(v[0], v)
  }
  for (const [t, v] of hits) packets.set(t, v)
  const timeline = [...packets.values()].sort((a, b) => a[0] - b[0])
  const times = [...hits.keys()].sort((a, b) => a - b)
  let i = 0
  for (const v of track) {
    const t = v[0]
    while (i < times.length && times[i] < t) i++
    const dt = Math.min(t - (times[i - 1] ?? -Infinity), (times[i] ?? Infinity) - t)
    if (dt >= 900) continue
    const pit = hits.get(times[i - 1])?.[7] === 4 || hits.get(times[i])?.[7] === 4
    const window = pit ? 900 : 300
    if (dt >= window) continue
    const hit = hits.get(t)
    if (hit) {
      v[1] = hit[1]
      v[2] = hit[2]
      v[7] = 2
      continue
    }
    const j = upperTime(timeline, t)
    if (!j || (timeline[j - 1][0] !== t && (!timeline[j] || timeline[j][0] - timeline[j - 1][0] > 650))) continue
    const xy = posAt(timeline, t)
    const f = Math.min(1, (window - dt) / (pit ? 500 : 220))
    const weight = f * f * (3 - 2 * f)
    v[1] += weight * (xy[0] - v[1])
    v[2] += weight * (xy[1] - v[2])
  }
}
function cleanTrack(raw) {
  if (!raw?.length) return []
  const sorted = raw.slice().sort((a, b) => a[0] - b[0] || Number(a[7] === 1) - Number(b[7] === 1))
  const mem = sorted.filter((v) => v[7] === 1)
  const out = sorted.map((v) => {
    const row = [v[0], v[1], v[2], v[3], v[4], v[5], v[6]]
    if (v[7] === 1 || !mem.length) return row
    const mi = upperTime(mem, v[0])
    const pm = mem[mi - 1],
      nm = mem[mi]
    if (pm && v[0] - pm[0] <= 500) {
      if (nm && nm[0] - pm[0] <= 1200 && Math.hypot(nm[1] - pm[1], nm[2] - pm[2]) <= 14) {
        const r = (v[0] - pm[0]) / (nm[0] - pm[0] || 1)
        row[1] = pm[1] + r * (nm[1] - pm[1])
        row[2] = pm[2] + r * (nm[2] - pm[2])
      } else {
        row[1] = pm[1]
        row[2] = pm[2]
      }
    } else if (pm && nm && nm[0] - pm[0] <= 900) {
      const r = (v[0] - pm[0]) / (nm[0] - pm[0] || 1)
      const ix = pm[1] + r * (nm[1] - pm[1]),
        iy = pm[2] + r * (nm[2] - pm[2])
      if (Math.hypot(row[1] - ix, row[2] - iy) > 1.5) {
        row[1] = ix
        row[2] = iy
      }
    }
    return row
  })
  // Single-pass stale-echo bounce filter for non-memory packets.
  for (let i = 1; i < out.length - 1; i++) {
    if (sorted[i][7] === 1) continue
    const a = out[i - 1],
      b = out[i],
      c = out[i + 1]
    if (c[0] - a[0] > 900) continue
    const dab = Math.hypot(b[1] - a[1], b[2] - a[2]),
      dbc = Math.hypot(c[1] - b[1], c[2] - b[2]),
      dac = Math.hypot(c[1] - a[1], c[2] - a[2])
    if (dab > 2.2 && dbc > 2.2 && dac < Math.min(dab, dbc) * 0.7) {
      const r = (b[0] - a[0]) / (c[0] - a[0] || 1)
      b[1] = a[1] + r * (c[1] - a[1])
      b[2] = a[2] + r * (c[2] - a[2])
    }
  }
  return out
}
const player = (id) => /^10[\dA-F]{6}$/i.test(id)
export const fmt = (ms) =>
  Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0')
export class Engine {
  constructor(done = () => {}) {
    this.done = done
    this.history = []
    this.reset({ name: '未知场景', id: '0' })
  }
  reset(zone) {
    this.zone = zone
    this.mod = modules.find((m) => m.match(zone))
    this.ids = []
    this.people = new Map()
    this.marks = {}
    this.removedMarks = new Set()
    this.enemies = new Map()
    this.active = null
    this.clock = 0
  }
  actor(id) {
    if (!this.people.has(id)) this.people.set(id, { id, job: '?', name: '', effects: new Map() })
    return this.people.get(id)
  }
  begin(t) {
    this.pendingCasts = new Map()
    const p = (this.active = {
      start: t,
      end: t,
      no: this.history.length + 1,
      zone: this.zone,
      mod: this.mod.id,
      party: [],
      marks: [[t, { ...this.marks }, [...this.removedMarks]]],
      hits: [],
      signs: [],
      towers: [],
      bosses: [],
      deaths: [],
      casts: [],
      moves: [],
      pushes: [],
      phases: [[t, 1]],
      outcome: '进行中',
    })
    Object.defineProperty(p, 'raw', { value: [], writable: true })
    for (const [id, v] of this.enemies) {
      if (this.mod.bossVisible) this.updateBoss(p, id, v, t)
      else if (v.hp > 1000000 && v.radius >= 2 && !(this.mod.hidden?.(v)))
        p.bosses.push({ id, track: [[t, v.x, v.y, v.heading, v.radius]] })
    }
    for (const id of this.ids.length ? this.ids : [this.self]) this.join(p, id)
  }
  updateBoss(p, id, v, t) {
    if (!p) return
    let boss = p.bosses.findLast(b => b.id === id && !b.end)
    if (this.mod.bossVisible && t < p.phases.at(-1)[0]) return
    if (this.mod.bossVisible ? !this.mod.bossVisible(p, id, v) : this.mod.skipBoss?.(p, id, v)) {
      if (boss) boss.end = t
      return
    }
    if (this.mod.bossVisible || (v.hp > 1000000 && v.radius >= 2 && Number.isFinite(v.x + v.y))) {
      if (!boss) {
        boss = { id, track: [] }
        const label = this.mod.bossLabel?.(v.npc)
        if (label) boss.label = label
        p.bosses.push(boss)
      }
      boss.track.splice(upperTime(boss.track, t), 0, [t, v.x, v.y, v.heading, v.radius])
    }
  }
  join(p, id) {
    if (!player(id) || p.party.some((a) => a.id === id) || p.party.length >= 8) return
    const a = this.actor(id)
    p.party.push({
      id,
      name: a.name,
      job: a.job,
      track: a.last ? [[p.start, ...a.last]] : [],
      buffs: [...a.effects.values()].filter((b) => b[1] > p.start).map((b) => [...b]),
    })
  }
  finish(t, outcome) {
    const p = this.active
    if (!p) return
    this.active = null
    p.end = Math.max(t, p.start)
    p.outcome = outcome
    if (!p.party.length) return
    Object.defineProperty(p, 'archive', { value: gzipSync(p.raw.join('\n'), { level: 1 }) })
    p.raw = null
    this.mod.rememberRoles?.(p, this.history)
    this.history.push(p)
    this.done(p)
  }
  line(line) {
    const k = line.slice(0, line.indexOf('|'))
    if (
      ![
        '01',
        '02',
        '03',
        '04',
        '27',
        '35',
        '257',
        '263',
        '264',
        '11',
        '20',
        '21',
        '22',
        '23',
        '25',
        '26',
        '28',
        '29',
        '30',
        '33',
        '34',
        '37',
        '38',
        '39',
        '260',
        '261',
        '270',
        '271',
        '273',
      ].includes(k)
    )
      return
    const x = line.split('|'),
      t = Date.parse(x[1])
    if (!Number.isFinite(t)) return
    // Let the encounter use director records or recover a missing pull boundary.
    const action = this.mod.boundary?.(this.active, k, x, t)
    if (action?.finish && this.active) {
      if (!action.start) this.active.raw.push(line)
      this.finish(action.end ?? t, action.finish)
    }
    if (action?.start && !this.active) this.begin(t)
    this.active?.raw.push(line)
    this.clock = Math.max(t, this.clock)
    if (k === '02') {
      this.self = x[2]
      this.actor(x[2]).name = x[3]
      return
    }
    if (k === '01') {
      if (this.zone.id !== x[2]) this.reset({ id: x[2], name: x[3] })
      return
    }
    if (k === '260') {
      if (
        x[2] === '1' &&
        !this.active &&
        (this.mod.allowStart?.(x, this.history) ?? true)
      ) {
        this.begin(t)
        this.active.raw.push(line)
      }
      // 260 may drop personal combat while the encounter remains active during a phase change.
      if (x[2] === '0' && this.active && this.mod.allowStop?.(x) !== false)
        this.finish(t, '脱战')
      return
    }
    if (k === '33' && x[3] === '8000000D' && x[4] === '00') {
      const prev = this.history.at(-1)
      if (
        !this.active &&
        prev?.zone === this.zone &&
        prev.outcome === '脱战' &&
        Math.abs(t - prev.end) < 5000
      ) {
        prev.end = Math.max(prev.end, t)
        prev.outcome = '团灭'
        this.done(prev)
      } else this.finish(t, '团灭')
      return
    }
    if (k === '33' && x[3] === '40000003') {
      const prev = this.history.at(-1)
      if (
        !this.active &&
        prev?.zone === this.zone &&
        prev.outcome === '脱战' &&
        Math.abs(t - prev.end) < 5000
      ) {
        prev.outcome = '完成'
        prev.end = Math.max(prev.end, t)
        this.done(prev)
        return
      }
      this.finish(t, '完成')
      return
    }
    const p = this.active
    if (p) p.end = Math.max(p.end, t)
    // ACT may emit the initial memory snapshot before the zone change.
    if (k === '03' && x[2]?.startsWith('4') && this.mod.seedEnemy) {
      const seed = this.mod.seedEnemy(x)
      if (seed) {
        const v = { ...seed, ...this.enemies.get(x[2]) }
        this.enemies.set(x[2], v)
        this.updateBoss(p, x[2], v, t)
      }
    }
    if (p && this.mod.event) {
      try {
        const phase = p.phases.at(-1)
        this.mod.event(p, k, x, t, this.enemies)
        if (this.mod.bossVisible && phase !== p.phases.at(-1))
          for (const [id, v] of this.enemies) this.updateBoss(p, id, v, t)
      } catch (error) {
        console.error(p.mod, '事件解析失败，使用基础回放', error.message)
        this.mod = generic
        p.mod = generic.id
        p.towers = []
      }
    }
    if ((k === '270' || k === '271') && this.mod.followBoss?.(p, x[2])) {
      const boss = p.bosses.findLast(b => b.id === x[2] && !b.end)
      const enemy = this.enemies.get(x[2])
      // A delayed movement packet must not extend a new visibility interval backwards.
      if (this.mod.bossVisible && t < boss?.track[0]?.[0]) return
      if (boss && enemy && x[6] && x[7] && x[3] && Number.isFinite(+x[3]) &&
          this.mod.inBounds(+x[6], +x[7], this.mod.radius)) {
        const row = [t, +x[6], +x[7], +x[3], enemy.radius]
        const index = upperTime(boss.track, t)
        if (index === boss.track.length) Object.assign(enemy, { x: row[1], y: row[2], heading: row[3] })
        boss.track.splice(index, 0, row)
      }
      return
    }
    if (k === '04' || (k === '261' && x[3]?.startsWith('4'))) {
      const id = k === '04' ? x[2] : x[3]
      if (k === '04' || x[2] === 'Remove') {
        const boss = p?.bosses.findLast((b) => b.id === id && !b.end)
        if (p) endHealth(p, t, id)
        this.enemies.delete(id)
        if (boss) boss.end = t
        return
      }
      const v = this.enemies.get(id) || { heading: 0 }
      for (let i = 4; i < x.length - 1; i += 2) {
        if (x[i] === 'BNpcID') v.npc = parseInt(x[i + 1], 16)
        const prop = {
          MaxHP: 'hp',
          Radius: 'radius',
          PosX: 'x',
          PosY: 'y',
          Heading: 'heading',
          ModelStatus: 'model',
        }[x[i]]
        if (prop && Number.isFinite(+x[i + 1])) v[prop] = +x[i + 1]
      }
      this.enemies.set(id, v)
      this.updateBoss(p, id, v, t)
      return
    }
    if (k === '11') {
      this.ids = x.slice(3, 3 + Math.min(+x[2], 8)).filter(player)
      if (p) for (const id of this.ids) this.join(p, id)
      return
    }
    if (k === '29' && p) {
      const n = Number(x[3])
      if (!Number.isInteger(n) || n < 0 || n > 16) return
      const add = x[2] === 'Add'
      for (const s of p.signs) {
        if (!s.end && (add ? s.n === n || s.id === x[6] : s.n === n && s.id === x[6])) s.end = t
      }
      if (add && player(x[6])) p.signs.push({ n, id: x[6], start: t })
      return
    }
    if (k === '28') {
      if (!/^[0-7]$/.test(x[3])) return
      if (x[2] === 'Add') {
        if (!x[6] || !x[7] || !Number.isFinite(+x[6] + +x[7])) return
        this.marks[x[3]] = [+x[6], +x[7]]
        this.removedMarks.delete(x[3])
      } else if (x[2] === 'Delete' || x[2] === 'Remove') {
        delete this.marks[x[3]]
        this.removedMarks.add(x[3])
      }
      if (p) p.marks.push([t, { ...this.marks }, [...this.removedMarks]])
      return
    }
    const slot = (id) => p?.party.find((a) => a.id === id)
    const sample = (id, j, h, face = j + 3, src = 0) => {
      if (!player(id) || !x[j] || !x[j + 1]) return
      const a = this.actor(id),
        v = a.last || [0, 0, 0, 0, 0, 0]
      const val = (i, old) => (i != null && x[i] !== '' && Number.isFinite(+x[i]) ? +x[i] : old)
      const s = [
        +x[j],
        +x[j + 1],
        val(face, v[2]),
        val(h, v[3]),
        val(h == null ? null : h + 1, v[4]),
        val(h == null ? null : h + 2, v[5]),
      ]
      if (!s.every(Number.isFinite)) return
      a.last = s
      const b = slot(id)
      if (b) b.track.push([t, ...s, src])
    }
    const id = x[2]
    if (p && (k === '21' || k === '22' || k === '37' || k === '38' || k === '39')) {
      const action = k === '21' || k === '22'
      const target = action ? x[6] : id
      const offset = action ? 24 : k === '39' ? 4 : 5
      if (target?.startsWith('4') && x[offset] && p.bosses.some(b => b.id === target && !b.end)) {
        const enemy = this.enemies.get(target)
        const name = action ? x[7] : x[3]
        const info = this.mod.healthTarget
          ? this.mod.healthTarget(p.phases.at(-1)[1], enemy?.npc, name)
          : { name }
        if (info) recordHealth(p, t, target, info.name, +x[offset], +x[offset + 1] || enemy?.hp, info.order)
      }
    }
    if (k === '03') {
      if (player(id)) {
        const a = this.actor(id)
        a.name = x[3]
        a.job = jobs[parseInt(x[4], 16)] || '?'
        if (slot(id)) Object.assign(slot(id), { name: a.name, job: a.job })
        sample(id, 17, 11, 20, 0)
      } else if (p) this.mod.spawn?.(p, x, t)
    } else if (k === '261' && player(x[3])) {
      const a = this.actor(x[3]),
        s = a.last?.slice() || [null, null, 0, 0, 0, 0]
      let changed = false,
        hasPos = false
      for (let i = 4; i < x.length - 1; i += 2) {
        const j = ['PosX', 'PosY', 'Heading', 'CurrentHP', 'MaxHP', 'CurrentMP'].indexOf(x[i])
        if (j >= 0 && Number.isFinite(+x[i + 1])) {
          s[j] = +x[i + 1]
          changed = true
          if (j === 0 || j === 1) hasPos = true
        }
      }
      if (changed && s[0] != null && s[1] != null) {
        a.last = s
        slot(x[3])?.track.push([t, ...s, hasPos ? 1 : 3])
      }
    } else if (k === '270' || k === '271') sample(id, 6, null, 3, 1)
    else if (k === '37' || k === '38') sample(id, 11, 5, 14, 0)
    else if (k === '39') sample(id, 10, 4, 13, 0)
    else if (k === '21' || k === '22') {
      sample(id, 40, 34, 43, 0)
      const actId = normHex(x[4])
      const impact = p && id.startsWith('4') && actId !== '7' &&
        this.mod.inBounds?.(+x[30], +x[31]) !== false &&
        (this.mod.impact?.(actId) || ([3, 5, 6].includes(parseInt(x[8], 16) & 255) ? 2 : 0))
      sample(x[6], 30, 24, 33, impact || 0)
      if (p) {
        if (SELF_MOVE_SKILLS.has(actId) && player(id) && slot(id)) {
          const prev = p.moves.findLast((m) => m.id === id && m.skill === actId)
          if (!prev || t - prev.t > 250) p.moves.push({ t, id, skill: actId, name: x[5] || actId, self: true })
        } else if (TARGET_MOVE_SKILLS.has(actId) && player(x[6]) && slot(x[6])) {
          const prev = p.moves.findLast((m) => m.id === x[6] && m.skill === actId)
          if (!prev || t - prev.t > 250)
            p.moves.push({ t, id: x[6], skill: actId, name: x[5] || actId })
        }
        if (id.startsWith('4') && slot(x[6])) {
          p.hits.push([t, x[4], x[5], id, p.party.indexOf(slot(x[6])), x[44]])
          const kind = this.mod.pushes?.[actId] || (hasKnockbackFlag(x) ? 'knockback' : '')
          if (kind) {
            const prev = p.pushes.findLast((q) => q.id === x[6] && q.kind === kind)
            if (!prev || t - prev.t > 400)
              p.pushes.push({ t, id: x[6], kind, skill: actId, name: x[5] || actId })
          }
        }
      }
    } else if (k === '20' && p && id.startsWith('4') && +x[8] > 0) {
      const boss = p.bosses.some(b => b.id === id) || this.mod.castBoss?.(x)
      const row = [t, x[3], x[5], +x[8], !!boss || !p.bosses.length]
      p.casts.push(row)
      this.pendingCasts.set(id, { skill: x[4], row })
    } else if (k === '23' && p) {
      const pending = this.pendingCasts.get(id)
      if (pending && pending.skill === x[4]) {
        pending.row[5] = t
        this.pendingCasts.delete(id)
      }
    } else if (k === '25' && slot(id)) {
      const b = slot(id)
      p.deaths.push({ t, title: b.job + ' 阵亡', detail: x[5] || '环境伤害', death: true })
      const a = this.actor(id)
      if (a.last) {
        a.last = [...a.last]
        a.last[3] = 0
        b.track.push([t, ...a.last])
      }
    } else if ((k === '26' || k === '30') && player(x[7])) {
      const a = this.actor(x[7]),
        key = id + '-' + x[5],
        b = slot(x[7])
      if (a.effects.has(key)) {
        const old = b?.buffs.findLast((v) => v[3] === key)
        if (old) old[1] = Math.min(old[1], t)
        a.effects.delete(key)
      }
      if (k === '26') {
        const effect = [t, t + (+x[4] || 9999) * 1000, x[3], key]
        effect.push(effect[1])
        a.effects.set(key, effect)
        b?.buffs.push([...effect])
      }
    }
  }
}
export function review(p, anonymous = false, scope = 'desktop') {
  if (p.mod === generic.id) return reviewFight(p, anonymous, scope, generic)
  const mod = pluginFor(p.mod)
  if (mod !== generic) {
    try {
      return reviewFight(p, anonymous, scope, mod)
    } catch (error) {
      console.error(p.mod, '专项分析失败，使用基础回放', error.message)
    }
  }
  return reviewFight({ ...p, mod: generic.id, towers: [], encounter: undefined }, anonymous, scope, generic)
}
function reviewFight(p, anonymous, scope, mod) {
  const assigned = assignments(p, scope)
  const party = assigned.party.map((a, i) => ({
    ...a,
    name: anonymous ? a.role : a.name,
    track: cleanTrack(a.track),
  }))
  const roleById = new Map(party.map((a) => [a.id, a]))
  const moves = (p.moves || [])
    .map((m) => {
      const a = roleById.get(m.id)
      return a ? { t: m.t, role: a.role, skill: m.skill, name: m.name } : null
    })
    .filter(Boolean)
    .sort((a, b) => a.t - b.t)
  const displacements = []
  const addDisp = (d) => {
    if (
      displacements.some(
        (x) => x.role === d.role && Math.abs(x.t - d.t) < 700 && Math.hypot(x.x0 - d.x0, x.y0 - d.y0) < 2,
      )
    )
      return
    displacements.push(d)
  }
  for (const q of p.pushes || []) {
    const a = roleById.get(q.id)
    if (!a || !a.track.length) continue
    const p0 = posAt(a.track, q.t - 120) || posAt(a.track, q.t)
    if (!p0) continue
    // Find when the player actually begins moving away from p0 and settles at peak displacement.
    let best = null,
      bestDist = 0,
      tStart = null,
      tArrive = q.t,
      prev = [q.t, p0[0], p0[1]],
      peakSpeed = 0
    for (const v of a.track) {
      if (v[0] < q.t - 50 || v[0] > q.t + 1300) continue
      const d = Math.hypot(v[1] - p0[0], v[2] - p0[1])
      const stepDt = v[0] - prev[0]
      if (stepDt > 0) {
        const sp = (Math.hypot(v[1] - prev[1], v[2] - prev[2]) * 1000) / stepDt
        if (sp > peakSpeed) peakSpeed = sp
      }
      if (tStart == null && d >= 0.8) tStart = Math.max(q.t, prev[0])
      if (d > bestDist) {
        bestDist = d
        best = [v[1], v[2]]
        tArrive = v[0]
      }
      prev = v
    }
    if (best && bestDist >= 3.0 && peakSpeed >= 9.5) {
      const startAt = tStart ?? q.t
      addDisp({
        t: startAt,
        arrive: Math.max(startAt, tArrive),
        end: Math.max(startAt, tArrive) + 1600,
        role: a.role,
        kind: q.kind,
        x0: Math.round(p0[0] * 100) / 100,
        y0: Math.round(p0[1] * 100) / 100,
        x1: Math.round(best[0] * 100) / 100,
        y1: Math.round(best[1] * 100) / 100,
      })
    }
  }
  // Forced march & confusion buffs (26 status lines)
  for (const a of party) {
    for (const b of a.buffs) {
      if (!/强制移动|混乱/.test(b[2])) continue
      const t0 = b[0],
        t1 = Math.min(b[1], b[0] + 6000)
      const p0 = posAt(a.track, t0),
        p1 = posAt(a.track, t1)
      if (p0 && p1 && Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) >= 2.0) {
        addDisp({
          t: t0,
          arrive: t1,
          end: t1 + 1200,
          role: a.role,
          kind: 'march',
          x0: Math.round(p0[0] * 100) / 100,
          y0: Math.round(p0[1] * 100) / 100,
          x1: Math.round(p1[0] * 100) / 100,
          y1: Math.round(p1[1] * 100) / 100,
        })
      }
    }
  }
  displacements.sort((a, b) => a.t - b.t)
  const result = mod.analyze?.(p, party) ?? {}
  const { events: special = [], badges = [], arenas, aoes = [] } = result
  const events = [...special, ...mod.review(p, party, badges), ...p.deaths].sort((a, b) => a.t - b.t)
  for (const a of party) alignImpacts(p.party.find(v => v.id === a.id).track, a.track)
  const { focus, death } = selectSnapshot(p, events)
  const at = focus?.t ?? (death ? Math.max(p.start, death.t - 1200) : Math.max(p.start, p.end - 2000))
  const summary =
    p.zone.name +
    ' #' +
    p.no +
    ' · ' +
    fmt(p.end - p.start) +
    ' ' +
    p.outcome +
    ' · ' +
    p.deaths.length +
    ' 次阵亡'
  const detail = [...(mod.context?.(events, focus) || []), focus, death]
    .filter(Boolean)
    .sort((a,b) => a.t - b.t)
    .map((e) => fmt(e.t - p.start) + ' ' + e.title + ' ' +
      (mod.describe?.(e) ?? e.detail))
    .join('\n')
  return {
    ...p,
    display: mod.display,
    chapters: mod.chapters?.(p, events, aoes, badges),
    waymarks: getWaymarks(p, anonymous),
    ...mod.layers?.(result),
    signs: (p.signs || [])
      .map(({ id, n, start, end }) => ({
        role: party.find((a) => a.id === id)?.role,
        n,
        start,
        end: end ?? p.end,
      }))
      .filter((s) => s.role),
    hits: anonymous
      ? p.hits.map((row) => {
          const h = [...row]
          h[4] = party.findIndex((a) => a.id === p.party[h[4]].id)
          return h
        })
      : undefined,
    badges,
    arenas,
    aoes,
    moves,
    displacements,
    pushes: undefined,
    rosterKey: assigned.key,
    party,
    events,
    at,
    summary,
    text: summary + (detail ? '\n' + detail : ''),
    center: mod.center,
    radius: mod.radius,
  }
}
