// Preserve visual casts even if no one took damage. Do not count decoys as hits.
const iceThunder = /^(BA98|BA9[BEF]|BAA[01])$/
const damage = { BA98: '扩大大冰封', BA9E: '扩大大冰封', BA9F: '劈啪啪暴雷', BAA1: '劈啪啪暴雷' }
const relevant = /^(BB1[EF]|BB2[2345]|C39[456]|BAA5)$/
export function collectMagic(a, k, x, t) {
  const m = (a.magic ??= { casts: [], ends: [], hits: [] })
  if (k === 'ff-hit') {
    if (damage[x.key]) m.hits.push([t, x.key, x.target])
    return
  }
  const key = x[4]
  if (k === '20' && relevant.test(key)) {
    m.casts.push({ t, key, src: x[2], duration: +x[8] * 1000 })
    return
  }
  if (k !== '21' && k !== '22' && k !== 'ff-end') return
  if (damage[key] && x[6]?.startsWith('1') && [3, 5, 6].includes(parseInt(x[8], 16) & 255))
    m.hits.push([t, key, x[6]])
  if (!relevant.test(key) || !x[2]?.startsWith('4')) return
  m.ends.push({ t, key, src: x[2], x: parseFloat(x[40]), y: parseFloat(x[41]) })
}

// FFLogs frequently supplies the helper's location only at cast completion.
export function ffMagic(p, collect, type, key, actor, start, t, loc, angle, duration) {
  const shared = iceThunder.test(key)
  if (!shared && !relevant.test(key)) return
  const src = /^BB1[EF]$/.test(key) ? actor.split(':').slice(0, 2).join(':') : actor
  const x = loc?.x / 100,
    y = loc?.y / 100
  if (!shared && type === 'begincast') collect(p, '20', { 2: src, 4: key, 8: duration / 1000 }, t)
  if (type !== 'cast') return
  if (shared) {
    if (!Number.isFinite(x + y + angle) || start == null) return
    collect(p, '20', { 2: src, 4: key, 8: (t - start) / 1000, 9: x, 10: y, 12: angle }, start)
    collect(p, '21', { 2: src, 4: key, 40: x, 41: y, 43: angle }, t)
  } else collect(p, 'ff-end', { 2: src, 4: key, 40: x, 41: y }, t)
}

export function checkMagic(p, entry, group, aoes, rules = true) {
  const m = p.encounter.magic
  if (!m) return
  const ends = m.ends.filter((e) => Number.isFinite(e.x + e.y) && Math.hypot(e.x - 100, e.y - 100) < 28)
  const castFor = (e) =>
    m.casts.findLast((c) => c.src === e.src && c.key === e.key && c.t <= e.t && e.t - c.t < 11000)
  for (const c of m.casts.filter((c) => /^BB1[EF]$/.test(c.key))) {
    const fire = c.key === 'BB1E'
    const mask = p.encounter.cross?.masks.findLast(
      (b) => b.id === c.src && ['45F', '460'].includes(b.code) && Math.abs(b.t - c.t) < 1200,
    )
    const real = mask?.code === '460'
    const title = (mask ? (real ? '真' : '假') : '') + (fire ? '烈焰' : '海啸')
    const detail = mask ? '后续' + (fire === real ? '钢铁' : '月环') : '真假未知'
    entry(c.t, title, detail, { magicCast: c.duration })
  }
  // The two sources straddle the center line by 9.5m. Using their difference
  // avoids a fixed compass assumption when the arena rotates or sides reverse.
  const life = ends.find((e) => e.key === 'C394'),
    dead = ends.find((e) => e.key === 'C395')
  if (
    life &&
    dead &&
    Math.abs(life.t - dead.t) < 500 &&
    Math.abs(Math.hypot(life.x - dead.x, life.y - dead.y) - 19) < 1
  ) {
    const angle = Math.atan2(life.y - dead.y, life.x - dead.x)
    for (const e of [life, dead]) {
      const live = e === life,
        dir = live ? angle : angle + Math.PI
      const color = live ? '168, 85, 247' : '59, 130, 246'
      aoes.push({
        kind: 'rect',
        side: live ? '生侧' : '死侧',
        angle: dir,
        x: 100 + Math.cos(dir),
        y: 100 + Math.sin(dir),
        w: 44,
        len: 21,
        color,
        stroke: live ? '216, 180, 254' : '147, 197, 253',
        flash: color,
        start: castFor(e)?.t ?? e.t - 5200,
        hit: e.t,
        end: e.t + 460,
      })
    }
  }
  for (const skill of ['BB22', 'BB23', 'BB24', 'BB25'])
    for (const wave of group(
      ends.filter((e) => e.key === skill).map((e) => [e.t, e]),
      400,
    )) {
      const first = wave[0][1],
        donut = ['BB23', 'BB24'].includes(first.key)
      const title = ['BB22', 'BB23'].includes(first.key) ? '混沌之炎' : '混沌之水'
      const centers = new Map()
      for (const [, e] of wave) centers.set(e.src, [e.x, e.y])
      const start = castFor(first)?.t ?? first.t - 4700
      entry(start, title + '预兆', rules ? (donut ? '月环 · 留中' : '钢铁 · 远离') : (donut ? '月环' : '钢铁'))
      aoes.push({
        kind: donut ? 'donut' : 'circle',
        skill: first.key,
        centers: [...centers.values()],
        start,
        hit: first.t,
        r: donut ? 40 : 6,
        rIn: donut ? 6 : 0,
        x: first.x,
        y: first.y,
      })
    }
}

export function reportMagicHits(a, players, name, report, badge) {
  const m = a.magic
  if (!m) return
  const waves = []
  for (const [t, key, id] of m.hits.slice().sort((a, b) => a[0] - b[0])) {
    if (!players.has(id)) continue
    const spell = damage[key]
    let wave = waves.findLast((w) => w.spell === spell && t - w.t < 400)
    if (!wave) waves.push((wave = { t, spell, ids: new Set() }))
    wave.ids.add(id)
  }
  for (const { t, spell, ids } of waves) {
    const stored = m.casts.some((c) => c.key === 'BAA5' && t >= c.t && t - c.t < 14000)
    report(t, (stored ? '储存魔法 · ' : '') + spell, [...ids].map(name).join('、') + ' 命中', true)
    for (const id of ids) badge(id, t, t + 1700, '命中')
  }
}
