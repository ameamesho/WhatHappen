// Coordinates in arena units, headings in ACT radians (zero points south).
const gems = new Map([
  ['1EC03A', 'fire'],
  ['1EC03B', 'water'],
  ['1EC03C', 'wind'],
])
const valid = (p) => p && Math.hypot(p.x - 100, p.y - 100) < 36
export function collectFields(a, phase, k, row, t) {
  if (phase === 3 && k === '261') {
    const actor = row[3]
    if (row[2] === 'Remove') {
      const gem = a.crystals?.findLast((c) => c.actor === actor && c.end == null)
      if (gem) gem.end = t
    } else if (row[2] === 'Add') {
      const field = (name) => {
        const idx = row.indexOf(name)
        return idx < 0 ? undefined : row[idx + 1]
      }
      const element = gems.get(field('BNpcID'))
      if (!element) return
      const gem = { actor, start: t, element, x: +field('PosX'), y: +field('PosY') }
      if (valid(gem)) (a.crystals ??= []).push(gem)
    }
    return
  }
  if (phase !== 5) return
  if (k === '257' && row[3] === '00200010' && /^1[4-9A-C]$/.test(row[4])) {
    ;(a.pitChanges ??= []).push(t)
    return
  }
  const actor = row[2]
  if (k === '271') {
    if (actor?.startsWith('4'))
      (a.fieldMoves ??= new Map()).set(actor, { t, h: +row[3], x: +row[6], y: +row[7] })
    return
  }
  if (!['263', '264', '21', '22', 'ff-field'].includes(k)) return
  const skill = k === '21' || k === '22' ? row[4] : row[3]
  if (!/^(C183|C269|BB3C|BB3D|BB37)$/.test(skill)) return
  const cast = k === '263' || (k === 'ff-field' && row.cast)
  if (cast && skill !== 'C183' && skill !== 'BB3C' && skill !== 'BB37') return
  const events = (a.fieldEvents ??= [])
  if (
    events.some(
      (e) => e.actor === actor && e.skill === skill && e.cast === cast && Math.abs(e.t - t) < 100,
    )
  )
    return
  let pos
  if (k === 'ff-field') pos = { x: row.x, y: row.y, h: row.h }
  else if (cast) pos = { x: +row[4], y: +row[5], h: +row[7] }
  else {
    // Source coordinates on 21/22 can belong to the previous use of this helper.
    const move = a.fieldMoves?.get(actor)
    if (move && Math.abs(t - move.t) < 400) pos = move
  }
  if (!valid(pos)) pos = {}
  events.push({ actor, t, cast, skill, x: pos.x, y: pos.y, h: pos.h })
}
function lane(e) {
  if (!valid(e) || !Number.isFinite(e.h)) return
  const angle = Math.PI / 2 - e.h
  // 263 gives the near end of a lane. Movement events give its midpoint.
  const offset = Math.hypot(e.x - 100, e.y - 100) > 18 ? 20 : 0
  const x = e.x + offset * Math.cos(angle),
    y = e.y + offset * Math.sin(angle)
  if (Math.hypot(x - 100, y - 100) > 16) return
  return { kind: 'rect', centered: true, w: 10, len: 40, x, y, angle, style: 'flood' }
}
// BB37 creates two permanent openings. BB38 is the separate bait at the party.
// 257 indices 14..1C signal the floor change, 1D..20 belong to the bait.
function addPits(out, p, events) {
  const casts = events.filter((e) => e.skill === 'BB37' && e.cast)
  const hits = events.filter((e) => e.skill === 'BB37' && !e.cast)
  const seen = new Set()
  function add(point, start) {
    if (!valid(point) || start > p.end) return
    const snap = (n) => 100 + Math.round((n - 100) / 13.5) * 13.5
    const x = snap(point.x),
      y = snap(point.y)
    const key = x + ',' + y
    if (seen.has(key) || Math.hypot(x - 100, y - 100) > 20 || Math.hypot(point.x - x, point.y - y) > 0.3)
      return
    seen.add(key)
    // Visible edges measured in two recordings. Neither radius is a hit test.
    out.push({
      kind: 'circle',
      style: 'abyss',
      skill: 'BB37',
      x,
      y,
      r: 8,
      innerRadius: 6,
      start,
      hit: start,
      end: p.end,
    })
  }
  for (const cast of casts) {
    const hit = hits.find((h) => h.actor === cast.actor && Math.abs(h.t - cast.t - 5000) < 500)
    const opened = p.encounter.pitChanges?.find((t) => Math.abs(t - cast.t - 5540) < 500)
    if (opened != null || hit) add(valid(cast) ? cast : hit, opened ?? hit.t + 580)
  }
  // FFLogs may supply only a cast completion with source coordinates.
  for (const h of hits) {
    if (!casts.some((c) => c.actor === h.actor && Math.abs(h.t - c.t - 5000) < 500)) add(h, h.t + 580)
  }
}
export function fieldAoes(p) {
  const a = p.encounter
  const out = []
  for (const { actor, end, ...gem } of a?.crystals ?? []) {
    const until = Math.min(end ?? Infinity, p.phases.find(([, n]) => n > 3)?.[0] ?? Infinity, p.end)
    out.push({ ...gem, kind: 'crystal', end: until, hit: until })
  }
  const events = a?.fieldEvents ?? []
  addPits(out, p, events)
  const hits = events.filter((e) => !e.cast)
  const lanes = []
  for (const e of events.filter((e) => e.cast && e.skill === 'C183')) {
    const rect = lane(e)
    if (!rect) continue
    const finish = hits.find(
      (b) => b.skill === 'C183' && b.actor === e.actor && b.t > e.t && b.t - e.t < 2000,
    )
    const end = finish?.t ?? e.t + 1470
    out.push({
      ...rect,
      skill: e.skill,
      start: e.t,
      hit: end,
      end: end - 1,
      color: '47,159,255',
      stroke: '137,228,255',
    })
    lanes.push({ rect, time: e.t })
  }
  // The four pairs of C183 warnings and C269 hits use different helpers.
  const floods = hits.filter((e) => e.skill === 'C269').map((e) => ({ t: e.t, rect: lane(e) }))
  for (const f of floods) {
    const match = lanes.find(
      (l) =>
        !l.used &&
        Math.abs(f.t - l.time - 6000) < 350 &&
        f.rect &&
        Math.hypot(l.rect.x - f.rect.x, l.rect.y - f.rect.y) < 0.3,
    )
    if (match) {
      match.used = true
      f.matched = true
    }
  }
  for (const f of floods) {
    if (!f.rect || (p.origin === 'fflogs' && !f.matched)) {
      const match = lanes.find((l) => !l.used && Math.abs(f.t - l.time - 6000) < 350)
      if (match) {
        match.used = true
        f.rect = match.rect
      } else if (!f.rect) continue
    }
    out.push({
      ...f.rect,
      skill: 'C269',
      start: f.t,
      hit: f.t,
      end: f.t + 520,
      flash: '30,179,255',
      stroke: '212,253,255',
      alpha: 1.35,
    })
  }
  const used = new Set()
  function tile(skill, x, y, start, hit, angle, extra) {
    out.push({
      kind: 'circle',
      style: 'exaflare',
      skill,
      x,
      y,
      r: 6,
      start,
      hit,
      end: hit + 450,
      angle,
      ...extra,
    })
  }
  const exaCasts = events
    .filter((e) => e.cast && e.skill === 'BB3C' && valid(e) && Number.isFinite(e.h))
    .slice()
    .sort((u, v) => u.t - v.t)
  let wave = 0,
    prevWaveStart = -Infinity,
    laneId = 0
  for (const e of exaCasts) {
    const dx = 5 * Math.sign(Math.sin(e.h)),
      dy = 5 * Math.sign(Math.cos(e.h))
    if (Math.hypot(e.x - 100, e.y - 100) < 20 || Math.abs(Math.sin(2 * e.h)) < 0.98) continue
    if (e.t - prevWaveStart > 800) {
      wave++
      prevWaveStart = e.t
    }
    const lane = laneId++
    const first = hits.find(
      (b) => b.skill === 'BB3C' && b.actor === e.actor && Math.abs(b.t - e.t - 4000) < 400,
    )
    const base = first?.t ?? e.t + 4000
    for (let i = 0; i <= 6; i++) {
      const x = Math.round(e.x / 5) * 5 + i * dx,
        y = Math.round(e.y / 5) * 5 + i * dy
      const expected = base + (i ? 100 + i * 500 : 0)
      const b =
        i === 0
          ? first
          : hits.find(
              (h) =>
                !used.has(h) &&
                h.skill === 'BB3D' &&
                Math.abs(h.t - expected) < 350 &&
                Math.hypot(h.x - x, h.y - y) < 0.5,
            )
      if (b) used.add(b)
      tile(i ? 'BB3D' : 'BB3C', x, y, e.t, b?.t ?? expected, i ? undefined : Math.atan2(dy, dx), {
        wave,
        lane,
        firstHit: base,
      })
      // Missing impact (e.g. truncated pull) must never turn into a damage flash.
      if (!b) out.at(-1).end = expected - 1
    }
  }
  // FFLogs may retain a helper's previous coordinates. After exact matches,
  // pair remaining impacts to the observed lane cadence, one event per step.
  if (p.origin === 'fflogs') {
    for (const step of out) {
      if (step.skill !== 'BB3D' || step.end >= step.hit) continue
      const impact = hits
        .filter((h) => !used.has(h) && h.skill === 'BB3D' && Math.abs(h.t - step.hit) < 200)
        .sort((a, b) => Math.abs(a.t - step.hit) - Math.abs(b.t - step.hit))[0]
      if (!impact) continue
      used.add(impact)
      step.hit = impact.t
      step.end = impact.t + 450
      step.estimated = true
    }
  }
  for (const b of hits)
    if (!used.has(b) && valid(b) && /^BB3[CD]$/.test(b.skill)) tile(b.skill, b.x, b.y, b.t, b.t)
  return out
}
