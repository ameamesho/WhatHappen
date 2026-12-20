import umad, { umadTarget } from './mechanics/umad.mjs'

// Cast starts usually have duration but no position. A reused helper can
// start another cast later, so never share a location across casts.
export function indexMechanics(events) {
  const pending = new Map(),
    completions = new Map(),
    members = new Map()
  for (const e of events) {
    if (e.type !== 'begincast' && e.type !== 'cast' && ![0xbaaa,0xbabe].includes(e.abilityGameID)) continue
    const key = [e.sourceID, e.sourceInstance ?? 0, e.abilityGameID].join(':')
    if (e.type === 'begincast') pending.set(key, e)
    if (e.type === 'cast') {
      const begin = pending.get(key)
      if (
        begin &&
        e.timestamp >= begin.timestamp &&
        e.timestamp - begin.timestamp < (begin.duration || 15000) + 1200
      )
        completions.set(begin, e)
      pending.delete(key)
    }
    if (
      [0xbaaa,0xbabe].includes(e.abilityGameID) &&
      (e.type === 'calculateddamage' || e.type === 'damage') &&
      e.packetID != null
    ) {
      if (!members.has(e.packetID)) members.set(e.packetID, new Set())
      members.get(e.packetID).add(String(e.targetID))
    }
  }
  // FFLogs can change helper IDs mid-cast. Only match remaining spatial
  // casts with interchangeable simultaneous helpers, after exact matches.
  const consumed = new Set(completions.values())
  const spatial = new Set([
    0xc183, 0xbb3c, 0xbb37, 0xba98, 0xba9b, 0xba9e, 0xba9f, 0xbaa0, 0xbaa1, 0xbacd, 0xbace,
  ])
  const remaining = events.filter(
    (e) => e.type === 'cast' && spatial.has(e.abilityGameID) && !consumed.has(e),
  )
  for (const e of events) {
    if (
      e.type !== 'begincast' ||
      !spatial.has(e.abilityGameID) ||
      completions.has(e) ||
      !(e.duration > 0)
    )
      continue
    const expected = e.timestamp + e.duration + 270
    const finish = remaining
      .filter(
        (v) =>
          !consumed.has(v) &&
          v.abilityGameID === e.abilityGameID &&
          Math.abs(v.timestamp - expected) < 300,
      )
      .sort((a, b) => Math.abs(a.timestamp - expected) - Math.abs(b.timestamp - expected))[0]
    if (finish) {
      completions.set(e, finish)
      consumed.add(finish)
    }
  }
  return { completions, members }
}

export function tower(p, e, members, actor, skill) {
  const loc = e.sourceResources
  if (!Number.isFinite(loc?.x + loc?.y) || Math.abs(Math.hypot(loc.x - 10000, loc.y - 10000) - 800) > 20) return
  const targets = [...(members.get(e.packetID) ?? [])].filter((id) => p.party.some((a) => a.id === id))
  const burst = skill === 'BABF'
  for (const id of burst || !targets.length ? [''] : targets) {
    // Use the ACT tower resolver including its 10.15 s fallback when 257 is absent.
    umad.event(
      p,
      '22',
      {
        2: actor,
        4: skill,
        6: id,
        40: loc.x / 100,
        41: loc.y / 100,
        46: targets.length ? String(targets.length) : '',
      },
      e.timestamp,
    )
  }
}

export function trackBoss(p, stage, id, npc, pos, t, heading) {
  if (
    !umadTarget(stage, npc) ||
    !Number.isFinite(pos?.x + pos?.y) ||
    Math.hypot(pos.x - 10000, pos.y - 10000) > 2200
  )
    return
  let boss = p.bosses.find((b) => b.id === id && b.phase === stage)
  if (!boss) {
    boss = { id, phase: stage, track: [] }
    p.bosses.push(boss)
  }
  const prev = boss.track.at(-1)
  const h = Number.isFinite(pos.facing) ? heading(pos.facing) : (prev?.[3] ?? 0)
  const radius = stage === 5 ? 8.01 : stage === 2 ? 6.02 : npc === 19509 ? 3.8 : 6
  if (!prev || prev[1] !== pos.x / 100 || prev[2] !== pos.y / 100 || prev[3] !== h)
    boss.track.push([t, pos.x / 100, pos.y / 100, h, radius])
}

// Status directions checked against ACT 1EC023 arrows. Resolve the two
// placements by expiry, not by application order (the same ID can repeat).
const directions = {
  '130C': Math.PI,
  '130D': 0,
  '130E': Math.PI / 2,
  '130F': -Math.PI / 2,
  '13D7': Math.PI,
  '13D8': 0,
  '13D9': Math.PI / 2,
  '13DA': -Math.PI / 2,
}
export function restoreObjects(p, objects) {
  const a = p.encounter
  if (!a) return
  for (const boss of p.bosses) {
    const next = p.phases.find(([, n]) => n > boss.phase)
    if (next) boss.end = next[0]
  }
  const phaseEnd = (n) => p.phases.find(([, s]) => s > n)?.[0] ?? p.end
  for (const { id, x, y, t } of objects.teleports) {
    const status = objects.directions.find((v) => v.id === id && Math.abs(v.end - t) < 600)
    if (!status || !Number.isFinite(x + y) || Math.hypot(x - 100, y - 100) > 21) continue
    const h = directions[status.key]
    if (h == null) continue
    a.arrows.push({ x, y, h, start: t, end: Math.min(phaseEnd(1), t + 19000), estimated: true })
  }
  // BAAF helper locations are the earlier BAAC fields. Validate them against
  // an actual target at placement before drawing a persistent field.
  for (const { x, y, t } of objects.pools) {
    const match = objects.gravity
      .filter((v) => v.t < t && t - v.t < 42000)
      .map((v) => ({ t: v.t, d: Math.hypot(v.x - x, v.y - y) }))
      .sort((u, v) => u.d - v.d)[0]
    if (match?.d < 0.8)
      a.pools.push({ x, y, start: match.t, end: Math.min(t + 2600, phaseEnd(1)), estimated: true })
  }
  const seen = new Set()
  for (const { skill, x, y, t } of objects.gems) {
    const element = { BAF4: 'fire', BAF5: 'water', BAF8: 'wind' }[skill]
    if (!objects.birth || t < objects.birth || t - objects.birth > 80000 || seen.has(element)) continue
    if (!(Math.abs(Math.abs(x - 100) - 9.9) < 0.1 && Math.abs(Math.abs(y - 100) - 9.9) < 0.1)) continue
    if (a.crystals?.some((c) => Math.hypot(c.x - x, c.y - y) < 1)) continue
    seen.add(element)
    ;(a.crystals ??= []).push({
      element,
      x,
      y,
      start: objects.birth,
      end: Math.min(t + 650, phaseEnd(3)),
      estimated: true,
    })
  }
}
