const stored = { '13DC': '分摊', '13DD': '分散', '13DE': '扇形' }
const pairs = [
  ['MT', 'H1'],
  ['ST', 'H2'],
  ['D1', 'D3'],
  ['D2', 'D4'],
]
const tank = (a) => ['战', '骑', '暗', '绝'].includes(a.job)

export function collectP2(a, k, x, t) {
  // Reused BAE0 helpers can still have the previous mechanic's position in 21/22.
  // The network move (271) and combatant change (261) describe the new landing.
  if (k === '271' || (k === '261' && x[2] === 'Change')) {
    const id = k === '271' ? x[2] : x[3]
    if (!id?.startsWith('4')) return
    const ix = k === '271' ? 6 : x.indexOf('PosX') + 1
    const iy = k === '271' ? 7 : x.indexOf('PosY') + 1
    if (!ix || !iy || !(+x[ix] > 0 && +x[iy] > 0)) return
    const positions = (a.p2Positions ??= new Map())
    if (!(positions.get(id)?.t > t)) {
      const ih = k === '271' ? 3 : x.indexOf('Heading') + 1
      const prev = positions.get(id)
      const h = ih && x[ih] ? +x[ih] : prev && t - prev.t < 200 ? prev.h : NaN
      positions.set(id, { t, sx: +x[ix], sy: +x[iy], h })
    }
  }
  if (k === 'ff-triangle' || ((k === '21' || k === '22') && x[4] === 'BAE0')) {
    const pos = k === 'ff-triangle' ? { t, sx: x.sx, sy: x.sy } : a.p2Positions?.get(x[2])
    if (pos && t - pos.t >= 0 && t - pos.t <= 800)
      a.p2aoe.push({ type: 'hit', skill: 'BAE0', t, id: x[2], sx: pos.sx, sy: pos.sy })
    return
  }
  // The two BACF helpers do not share Kefka's position.
  if (k === '20' && x[4] === 'C487' && +x[9] > 0 && +x[10] > 0) a.wingCenter = [+x[9], +x[10]]
  if (k === '264' && x[3] === 'BACF' && x[10]) (a.wingTargets ??= new Map()).set(x[2], { t, id: x[10] })
}

function towers(p, party, badges, begin, end) {
  const rows = party.map((a) => ({
    role: a.role,
    buffs: (a.buffs || [])
      .filter((b) => b[0] >= begin && b[0] < end)
      .map(([start, stop, , ref]) => ({ start, stop, label: stored[ref?.split('-')[0]] }))
      .filter((b) => b.label)
      .sort((a, b) => a.start - b.start),
  }))
  const first = Math.min(...rows.map((r) => r.buffs[0]?.start ?? Infinity))
  if (!Number.isFinite(first)) return
  const cast = p.hits.find((h) => h[1] === 'BABC' && h[0] >= begin)?.[0]
  const opening = rows.filter((r) => r.buffs[0]?.start <= first + 1000)
  const anchor = cast != null && Math.abs(first - cast) > 3500 ? cast + 1600 : first
  const shares = opening.filter((r) => r.buffs[0].label === '分摊')
  // Never reconstruct opening assignments from replacement buffs.
  const valid =
    opening.length === 8 &&
    (!cast || Math.abs(first - cast) < 3500) &&
    shares.length === 2 &&
    shares.filter((r) => r.role.startsWith('D')).length === 1 &&
    opening.filter((r) => r.buffs[0].label === '扇形').length === 3
  const groupA = pairs.filter((pair) => shares.some((r) => pair.includes(r.role))).flat()
  // Align each resolution separately so a missed BABE cannot renumber the following waves.
  const hits = p.hits.filter((h) => h[1] === 'BABE').map((h) => h[0])
  const changes = rows.flatMap((r) => r.buffs.map((b) => b.stop)).sort((a, b) => a - b)
  const bounds = [11600, 21600, 32700, 42700, 53700, 63700, 74800, 84800].map((offset) => {
    const expected = anchor + offset
    const hit = hits.find((t) => Math.abs(t - expected) < 2000) ?? expected
    return changes.find((t) => t >= hit + 200 && t <= hit + 1000) ?? hit + 600
  })
  const until = Math.min(end, bounds[7] + 1800)
  for (const { role, buffs } of rows) {
    const group = valid ? (groupA.includes(role) ? 'A' : 'B') : null
    const times = [...new Set([first, ...bounds, ...buffs.flatMap((b) => [b.start, b.stop]), until])]
      .filter((t) => t >= first && t <= until)
      .sort((a, b) => a - b)
    for (let i = 0; i < times.length - 1; i++) {
      const start = times[i],
        b = buffs.findLast((b) => b.start <= start)
      if (!b) continue
      const round = bounds.findIndex((t) => t > start) + 1
      const action =
        group && round ? ([1, 2, 3, 8].includes(round) === (group === 'A') ? '踩塔' : '闲人') : null
      badges.push({
        p2: true,
        role,
        start,
        end: times[i + 1],
        round,
        group,
        action,
        label: start < b.stop ? b.label : '无',
      })
    }
  }
}

export function checkP2(p, party, entry, badges) {
  const begin = p.phases.find(([, n]) => n === 2)?.[0]
  if (begin == null) return
  towers(p, party, badges, begin, p.phases.find(([, n]) => n > 2)?.[0] ?? p.end + 1)
  const { wingTargets, wingCenter } = p.encounter
  const targets = [...(wingTargets?.values() ?? [])]
  const chosen = party.filter((a) => targets.some((v) => v.id === a.id))
  if (!chosen.length) return
  const t = Math.min(...targets.map((v) => v.t))
  const bad = chosen.filter((a) => !tank(a))
  const name = (a) => a.role + '·' + a.job
  if (!bad.length) return entry(t, '破坏之翼·远近点名', chosen.map(name).join('、'))
  const distances = party
    .filter((a) => tank(a) || bad.includes(a))
    .map((a) => {
      const v = a.track
        .filter((v) => Math.abs(v[0] - t) <= 2000)
        .sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0]
      const dist = v && wingCenter ? Math.hypot(v[1] - wingCenter[0], v[2] - wingCenter[1]) : NaN
      return name(a) + ' ' + (Number.isFinite(dist) ? dist.toFixed(1) + 'm' : '未知')
    })
  entry(t, '破坏之翼·非T点名', bad.map(name).join('、') + ' 距首领 ' + distances.join(' / '), {
    warn: true,
  })
}

// Positive projection is the player's left when looking from origin toward arena center.
function leftOf(origin, a, b) {
  return (
    ((a.x - b.x) * (100 - origin.y) + (a.y - b.y) * (origin.x - 100)) /
    Math.hypot(origin.x - 100, origin.y - 100)
  )
}

export function towerPlan(p, party, wave, tags, previous) {
  const plan = new Map()
  if (wave.length !== 2 || tags.length !== 4 || new Set(tags.map((a) => a.role)).size !== 4) return plan
  const round = tags[0].round
  if (!round || !tags.every((a) => a.round === round && a.group === tags[0].group)) return plan
  const [a, b] = wave
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const side = leftOf(mid, a, b)
  if (!Number.isFinite(side) || Math.abs(side) < 1) return plan
  const [left, right] = side > 0 ? [a, b] : [b, a]
  const roles = (label) => tags.filter((t) => t.label === label).map((t) => t.role)
  const fan = roles('扇形'),
    spread = roles('分散'),
    stack = roles('分摊')
  const odd = round % 2 === 1
  if (fan.length !== (odd ? 1 : 2) || spread.length !== fan.length || stack.length !== (odd ? 2 : 0))
    return plan
  for (const r of fan) plan.set(r, left)
  for (const r of spread) plan.set(r, right)
  if (!odd) return plan
  if (round === 1) {
    for (const r of stack) {
      const partner = pairs.find((pair) => pair.includes(r))?.find((v) => v !== r)
      if (plan.has(partner)) plan.set(r, plan.get(partner))
    }
    return plan
  }
  // Different towers keep their previous sides; a shared tower has its own inward-facing frame.
  if (previous?.round !== round - 1) return plan
  const members = stack.map((role) => party.find((v) => v.role === role))
  const origin = members.map((m) =>
    previous.wave.find(
      (b) => b.resolved && b.count === 2 && m && b.members?.some((i) => p.party[i]?.id === m.id),
    ),
  )
  if (!origin.every(Boolean)) return plan
  const [tower, other] = origin
  if (tower !== other) {
    const pivot = { x: (tower.x + other.x) / 2, y: (tower.y + other.y) / 2 }
    const prevSide = leftOf(pivot, tower, other)
    if (Number.isFinite(prevSide) && Math.abs(prevSide) > 1) {
      plan.set(stack[0], prevSide > 0 ? left : right)
      plan.set(stack[1], prevSide > 0 ? right : left)
    }
    return plan
  }
  const points = members.map((m) => {
    const v = m.track?.findLast((v) => v[0] <= tower.end + 80 && v[0] >= tower.end - 1000)
    return v && { x: v[1], y: v[2] }
  })
  if (!points.every(Boolean)) return plan
  const delta = leftOf(tower, ...points)
  if (Number.isFinite(delta) && Math.abs(delta) >= 0.2) {
    plan.set(stack[0], delta > 0 ? left : right)
    plan.set(stack[1], delta > 0 ? right : left)
  }
  return plan
}
