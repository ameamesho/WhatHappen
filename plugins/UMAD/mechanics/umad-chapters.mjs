// Build before clipping so partial replays keep the original round numbers.
export function umadChapters(p, events, aoes, badges) {
  const chapters = []
  function add(phase, label, t, offset = 0) {
    if (!Number.isFinite(t)) return
    t += offset
    if (t < p.start || t > p.end || p.phases.filter(row => row[0] <= t).at(-1)?.[1] !== phase) return
    if (!chapters.some(c => c.phase === phase && c.label === label)) chapters.push({ phase, label, t })
  }
  const casts = re => p.casts.filter(c => re.test(c[2])).map(c => c[0])
  const traps = events.filter(e => /^连环环陷阱/.test(e.title))
  add(1, '一传', traps[0]?.t, -10000)
  add(1, '二传', traps[1]?.t, -10000)
  add(1, '三传', events.find(e => /^传送/.test(e.title))?.t)

  // An empty tower has a resolution packet but no player hit in p.hits.
  const towerWaves = events.filter(e => e.towerWave)
  const hits = events.filter(e => /^光之波动/.test(e.title) && !towerWaves.some(w => Math.abs(w.t - e.t) < 500))
  const rounds = [...towerWaves, ...hits].sort((a,b) => a.t - b.t)
  rounds.forEach(({ t }, i) => {
    const round = badges.find(b => b.p2 && b.start <= t && t < b.end)?.round ?? i + 1
    if (round <= 8) add(2, '第' + round + '轮塔', t)
  })

  add(3, '击退', casts(/^(真空波|Vacuum Wave)$/i)[0])
  add(3, '麻将', p.hits?.filter(h => h[1] === 'BAF8').at(-1)?.[0], 300)
  const spawns = (p.encounter?.holes ?? []).map(h => h.start).sort((a, b) => a - b)
  const waves = []
  for (const t of spawns) if (!waves.length || t - waves.at(-1) > 1800) waves.push(t)
  waves.slice(0, 4).forEach((t, i) => add(3, '黑洞' + (i + 1), t))

  add(4, '鸳鸯锅', aoes.find(a => a.side === '生侧' || a.side === '死侧')?.start)
  add(4, '一水雷', events.find(e => e.title === '水雷 1')?.t, -5000)
  add(4, '二水雷', events.find(e => e.title === '水雷 2')?.t, -5000)
  const release = casts(/^魔法放出$/)[0]
  add(4, '魔法放出', aoes.find(a => /^BB2[45]$/.test(a.skill) && a.hit >= (release ?? p.start))?.hit, -2000)

  const symphony = casts(/^癫狂交响曲$/)
  add(5, '癫狂1', symphony[0])
  add(5, '三星', casts(/^三星$/)[0])
  add(5, '癫狂2', symphony[1])
  return chapters.sort((a, b) => a.t - b.t)
}
