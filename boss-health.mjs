// Keep entity identifiers out of the serialized replay.
const tracks = new WeakMap()
export function recordHealth(p, t, id, name, hp, max, order = 0) {
  if (!Number.isFinite(hp) || hp < 0) return
  const phase = p.phases.at(-1)[1]
  let byId = tracks.get(p)
  if (!byId) tracks.set(p, (byId = new Map()))
  const key = phase + ':' + id
  let bar = byId.get(key)
  max = max || bar?.max
  if (!Number.isFinite(max) || max <= 0 || hp > max) return
  if (!bar) {
    bar = { name, phase, order, max, track: [] }
    byId.set(key, bar)
    ;(p.bossHealth ??= []).push(bar)
  }
  const prev = bar.track.at(-1)
  if (prev && prev[0] === t) prev[1] = hp
  else if (prev?.[1] !== hp) bar.track.push([t, hp])
}
export function endHealth(p, t, id) {
  const bar = tracks.get(p)?.get(p.phases.at(-1)[1] + ':' + id)
  if (bar) bar.end = t
}
