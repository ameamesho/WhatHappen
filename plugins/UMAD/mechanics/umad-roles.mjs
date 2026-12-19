// Absolute west to east, independent of the replay camera or waymarks.
const lanes = ['H2', 'H1', 'ST', 'MT', 'D1', 'D2', 'D3', 'D4']
const samples = new WeakMap()

function snapshot(p) {
  if (p.phases?.[0]?.[1] !== 1 || p.party.length !== 8) return
  const next = p.phases[1]?.[0] ?? Infinity
  const t = p.hits?.find(([at, id]) =>
    id === 'BAA8' && at < next && at >= p.start + 35000 && at <= p.start + 52000
  )?.[0]
  if (t == null) return
  const rows = []
  for (const a of p.party) {
    const v = a.track?.findLast((r) => r[0] <= t && Number.isFinite(r[1]))
    if (!v || t - v[0] > 1500 || v[1] < 78 || v[1] > 122) return
    rows.push({ id: a.id, x: v[1] })
  }
  rows.sort((a, b) => a.x - b.x)
  if (rows.some((a, i) => i && a.x - rows[i - 1].x < 1.5)) return
  return rows.map(a => a.id)
}

// Only raw observations count as votes. Never let an inferred lineup vote for itself.
export function rememberWave(p, history) {
  const ids = snapshot(p)
  const roster = JSON.stringify(p.party.map(a => [a.id, a.job]).sort())
  const previous = []
  for (let i = history.length - 1; i >= Math.max(0, history.length - 3); i--) {
    const prior = history[i]
    const row = samples.get(prior)
    if (row?.roster !== roster || prior.end > p.start || p.start - prior.end > 1800000) break
    if (row.ids) previous.push(row.ids)
    if (previous.length === 2) break
  }
  const stable = previous.length === 2 && previous[0].every((id, i) => id === previous[1][i])
  samples.set(p, { roster, ids, prior: stable ? previous[0] : null })
}

export function waveRoles(p) {
  if (p.mod !== 'umad') return
  const row = samples.get(p)
  const current = row ? row.ids : snapshot(p)
  const ids = row?.prior || current
  if (!ids) return
  const inherited = !current || current.some((id, i) => id !== ids[i])
  return {
    source: inherited ? '同队前两次波动炮' : 'P1 波动炮站位',
    roles: new Map(ids.map((id, i) => [id, lanes[i]])),
  }
}
