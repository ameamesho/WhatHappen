import { defaults } from './defaults.mjs'
const tank = (a) => ['战', '骑', '暗', '绝'].includes(a.job)

export function checkWings(p, party, entry) {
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

export function towerPlan(p, party, wave, tags, previous, pairs = defaults.pairs) {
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

export function assessTowers(p, party, wave, tags, previous, direction, label, warn, pairs) {
  const expected = party.filter((a) => tags.some((b) => b.role === a.role))
  const assigned = towerPlan(p, party, wave, tags, previous, pairs)
  const plan =
    expected.length !== 4
      ? ''
      : tags[0].group +
        '组参考  ' +
        (assigned.size
          ? wave
              .map(
                (b) =>
                  direction(b) +
                  '塔 ' +
                  expected
                    .filter((a) => assigned.get(a.role) === b)
                    .map(label)
                    .join('、'),
              )
              .join(' ｜ ') + (assigned.size < 4 ? '（分摊左右未知）' : '')
          : expected.map(label).join('、'))
  const corrections = []
  if (warn)
    for (const a of party) {
      const goal = assigned.get(a.role)
      const got = wave.find((b) => b.members?.some((i) => p.party[i]?.id === a.id))
      if (goal && got && goal !== got)
        corrections.push(label(a) + ' 踩了' + direction(got) + '塔，应去' + direction(goal) + '塔')
      else if (
        goal &&
        !got &&
        wave.every((b) => b.count != null && b.count === (b.members?.length || 0))
      )
        corrections.push(label(a) + ' 未踩塔，应去' + direction(goal) + '塔')
      else if (!got || !tags.length || assigned.has(a.role)) continue
      else if (!tags.some((t) => t.role === a.role))
        corrections.push(label(a) + ' 本轮闲人，踩了' + direction(got) + '塔')
    }
  const correction = corrections.join('；')
  return { plan, correction, warn }
}

export function towerAssignments(rows, first, cast, pairs) {
  const opening = rows.filter((r) => r.buffs[0]?.start <= first + 1000)
  const shares = opening.filter((r) => r.buffs[0].label === '分摊')
  // Never reconstruct opening assignments from replacement buffs.
  const valid =
    opening.length === 8 &&
    (!cast || Math.abs(first - cast) < 3500) &&
    shares.length === 2 &&
    shares.filter((r) => r.role.startsWith('D')).length === 1 &&
    opening.filter((r) => r.buffs[0].label === '扇形').length === 3
  const groupA = pairs.filter((pair) => shares.some((r) => pair.includes(r.role))).flat()
  return (role, round) => {
    const group = valid ? (groupA.includes(role) ? 'A' : 'B') : null
    const action = group && round ? ([1, 2, 3, 8].includes(round) === (group === 'A') ? '踩塔' : '闲人') : null
    return { group, action }
  }
}
