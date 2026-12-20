// ACT 29 marker codes. Each row is one BAFC resolution, starting at Kefka clockwise.
export const plan = [
  [[0], [0, 1]],
  [
    [0, 1, 2],
    [5, 1, 2],
    [5, 6, 2],
  ],
  [
    [5, 6, 7],
    [8, 6, 7],
    [8, 9, 7],
  ],
  [[8, 9], [9]],
]
const labels = ['攻击1', '攻击2', '攻击3', '', '', '锁链1', '锁链2', '锁链3', '禁止1', '禁止2']
const groups = [
  ['BBC', [0, 1, 2]],
  ['BBD', [5, 6, 7]],
  ['BBE', [8, 9]],
]
const compass = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
const unique = (xs) => [...new Set(xs)]

function assignment(n, active, states, party, t) {
  const [key, marks] = groups.find(([, arr]) => arr.includes(n))
  const members = unique(
    states.filter((b) => b.key === key && b.t <= t && party.some((a) => a.id === b.id)).map((b) => b.id),
  )
  const direct = active.find((s) => s.n === n)
  if (direct) {
    if (!party.some((a) => a.id === direct.id) || (members.length && !members.includes(direct.id)))
      return {}
    return { id: direct.id }
  }
  // Infer only one missing marker across the entire party, never one per group.
  const valid = active.filter((s) => labels[s.n] && party.some((a) => a.id === s.id))
  if (
    party.length !== 8 ||
    valid.length !== 7 ||
    unique(valid.map((s) => s.n)).length !== 7 ||
    unique(valid.map((s) => s.id)).length !== 7
  )
    return {}
  const free = members.filter((id) => !active.some((s) => s.id === id))
  const occupied = active.filter((s) => marks.includes(s.n) && members.includes(s.id))
  if (members.length === marks.length && free.length === 1 && occupied.length === marks.length - 1)
    return { id: free[0], inferred: true }
  return {}
}

export function checkLines(p, party, set, wave, round, step, overrides = {}) {
  const start = set[0][0],
    t = wave.at(-1)[0],
    expected = overrides[round + "." + step] ?? plan[round - 1]?.[step - 1]
  const anchor = p.encounter.anchors.find((a) => a.start <= start && a.end >= start)
  const uncertain = (reason) => ({ lines: [], reason })
  if (!anchor || p.encounter.anchors.indexOf(anchor) !== round - 1)
    return uncertain('缺少凯夫卡方位或轮次不完整')
  if (!expected) return uncertain('结算次数不符')
  // Prevent a missing first tick from shifting every subsequent assignment.
  const delta = t - start
  const due = 7200 + (step - 1) * ([1, 4].includes(round) ? 7100 : 5100)
  if (Math.abs(delta - due) > 1600) return uncertain('结算时间不符')
  const bySource = new Map()
  for (const [, id, source] of wave) {
    if (!bySource.has(source)) bySource.set(source, new Set())
    bySource.get(source).add(id)
  }
  if (bySource.size !== expected.length) return uncertain('线数不完整')
  const sources = []
  for (const [id, recipients] of bySource) {
    const hole = set.find(([, h]) => h.id === id)?.[1]
    if (!hole || Math.abs(Math.hypot(hole.x - 100, hole.y - 100) - 17) > 0.6)
      return uncertain('来源方位不明')
    const bearing = (Math.round((Math.atan2(hole.x - 100, 100 - hole.y) * 4) / Math.PI) + 8) % 8
    const order = (bearing + Math.round((anchor.heading * 4) / Math.PI) + 8) % 8
    sources.push({ hole, bearing, order, recipients })
  }
  if (unique(sources.map((s) => s.order)).length !== sources.length) return uncertain('来源方位重合')
  // Allow manual marking up to the first ray, then keep that assignment for all four rounds.
  const cutoff = p.encounter.holes.reduce((first,h)=>Math.min(first,h.hits[0]?.[0]??Infinity),t)
  const active = p.signs.filter((s) => s.start <= cutoff && (s.end == null || s.end > cutoff))
  const name = (id) => {
    const a = party.find((a) => a.id === id)
    if (!a) return '未知'
    return a.job + (party.filter((b) => b.job === a.job).length > 1 ? '(' + a.role + ')' : '')
  }
  const player = (id) => party.find((a) => a.id === id)?.role
  const lines = sources
    .sort((a, b) => a.order - b.order)
    .map(({ hole, bearing, recipients }, i) => {
      const n = expected[i],
        goal = assignment(n, active, p.encounter.states, party, t)
      const last = hole.links.findLast(([s]) => s <= t)?.[1]
      const actual = last
        ? recipients.has(last)
          ? last
          : null
        : recipients.size === 1
          ? [...recipients][0]
          : null
      const sign = active.find((s) => s.id === actual)
      const mismatch = !!(player(actual) && goal.id && actual !== goal.id)
      const extra = actual ? [...recipients].filter((id) => id !== actual).map(name) : []
      const missing = groups.flatMap(([, marks]) => marks).find((m) => !active.some((s) => s.n === m))
      const guess = missing != null ? assignment(missing, active, p.encounter.states, party, t) : {}
      const inferredName = (id) => name(id) + '（无头标，推断为' + labels[missing] + '）'
      const target = goal.inferred
        ? inferredName(goal.id)
        : labels[n] + (goal.id ? '·' + name(goal.id) : '（未确认）')
      const got = actual
        ? (guess.inferred && guess.id === actual
            ? inferredName(actual)
            : (labels[sign?.n] || '无头标') + '·' + name(actual)) + (last ? '' : '(按命中)')
        : '待核对'
      return {
        line: i + 1,
        direction: compass[bearing],
        x: hole.x,
        y: hole.y,
        marker: n,
        target,
        got,
        expectedRole: player(goal.id),
        actualRole: player(actual),
        inferred: !!goal.inferred,
        mismatch,
        extra,
        confirmed: !!(last && actual),
        unknown: !player(actual) || !goal.id,
        summary:
          i +
          1 +
          '线(' +
          compass[bearing] +
          ') 应接 ' +
          target +
          '，实接 ' +
          got +
          (extra.length ? '，另命中 ' + extra.join('、') : ''),
      }
    })
  return { lines }
}

export function assessLines({p, party, set, wave, round, step, overrides, counts, job, actual}) {
  const repeated = [...counts].filter(([, sources]) => sources.size > 1)
  const { lines, reason } = checkLines(p, party, set, wave, round, step, overrides)
  const wrong = lines.filter((l) => l.mismatch)
  const warn = repeated.length > 0 || wrong.length > 0 || lines.some((l) => l.extra.length)
  const detail = wrong.length
    ? wrong.map((l) => l.summary).join(' / ')
    : lines
        .filter((l) => l.extra.length)
        .map((l) => l.summary)
        .join(' / ')
  const summary = repeated.length
    ? '重复命中 ' + repeated.map(([id, sources]) => job(id) + ' ×' + sources.size).join('、') +
      (detail ? ' · ' + detail : '')
    : detail || actual
  const start = set[0][0]
  return {
    summary,
    fields: {
      warn, lines, reason, repeat: repeated.length > 0,
      afterDeath: p.deaths.some((d) => d.t >= start && d.t < wave[0][0]),
    },
  }
}
