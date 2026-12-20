import { collectKefka, slapLabels } from './kefka.mjs'
import { assessP3, checkThunder, mahjong } from '../solutions/p3.mjs'
import { collectImpact } from './p3-impacts.mjs'
const marks = [...'A2B3C4D1']
const water = { BAF3: ['混沌之炎', 2], BAF4: ['烈焰', 0], BAF5: ['海啸', 2], BAF6: ['混沌之水', 0] }
const avoid = {
  BAFD: '经度聚爆',
  BAFE: '纬度聚爆',
  BB01: '诅咒敕令',
  BAEE: '本色出演的我',
  BB06: '顶起',
  BAFF: '聚爆 · 冲击波',
}
const oct = (x, y) => ((Math.atan2(x - 100, 100 - y) * 4) / Math.PI + 8) % 8
const unique = (xs) => [...new Set(xs)]
export function collectP3(a, k, x, t) {
  const m = (a.p3 ??= {
    waves: [],
    elements: [],
    winds: [],
    white: [],
    falls: [],
    hp: [],
    quakes: [],
    damage: [],
  })
  collectImpact(m, k, x, t)
  collectKefka(m, k, x, t)
  if (k === '25') m.falls.push([t, x[2]])
  if (k === '37' && x[2]?.startsWith('1') && x[5] && a.holes.length) m.hp.push([t, x[2], +x[5], x[4]])
  if (k === '264' && x[3] === 'BAE3' && x[9] !== '' && Number.isFinite(+x[9]))
    m.waves.push([t, Math.round((-x[9] * 4) / Math.PI + 8) % 8])
  if (k === 'ff-wave') m.waves.push([t, Math.round(oct(x.x, x.y)) % 8])
  if (k === 'ff-hp') m.damage.push([t, x.id, x.amount])
  if (k !== '21' && k !== '22') return
  const skill = x[4],
    id = x[6]
  if (water[skill]) m.elements.push([t, skill])
  if (skill === 'BB13' && +x[40] > 0 && +x[41] > 0)
    m.winds.push([t, id, +x[40], +x[41], +x[30], +x[31], +x[33]])
  if (skill === 'BD66' && +x[25] > 0 && +x[24] > 0 && +x[24] < +x[25])
    m.white.push([t, id, +x[24], +x[25]])
  if (skill === 'BAFA' && id) m.quakes.push([t, id, x[44], +x[24]])
}

// Some helpers are still at center on the first FFLogs sample. Recover the
// missing octant from the time gap and two or more consistent rim samples.
export function rotation(waves, first) {
  const points = waves
    .map(([t, b]) => [Math.round((t - first) / 2000), b])
    .filter(([i]) => i >= 0 && i < 8)
  if (new Set(points.map(([i]) => i)).size < 2) return
  const possible = [1, -1].filter(
    (dir) => unique(points.map(([i, b]) => (b - i * dir + 8) % 8)).length === 1,
  )
  if (possible.length !== 1) return
  const dir = possible[0],
    start = (points[0][1] - points[0][0] * dir + 8) % 8
  return { dir, start }
}

export function checkP3(p, party, entry, badge, group, sets, rules) {
  const a = p.encounter,
    m = a.p3
  if (!m) return
  const byId = (id) => party.find((b) => b.id === id)
  const name = (id) => {
    const b = byId(id)
    return b ? b.role + '·' + b.job : '未知'
  }
  const target = (h) => p.party[h[4]]?.id
  const hits = (k) => p.hits.filter((h) => h[1] === k)
  const emit = (t, title, detail, warn = false, extra = {}) =>
    entry(t, title, detail, { p3: true, ...(rules && { warn }), ...extra })
  if (rules) assessP3({p, party, badge, group, sets, m, byId, name, target, hits, emit, water, avoid, unique})
  else {
    for (const [t, id, hp, max] of m.white)
      if (byId(id)) emit(t, '白洞', name(id) + ' ' + hp + '/' + max)
    const labels = { ...slapLabels, BB13: '真空波', ...avoid }
    for (const [key, [label]] of Object.entries(water)) labels[key] = label
    for (const [key, label] of Object.entries(labels))
      for (const wave of group(hits(key), 500)) {
        const ids = unique(wave.map(target))
        emit(wave[0][0], label, ids.map(name).join('、') + ' 命中')
        if (key === 'BAFF') for (const id of ids) badge(id, wave[0][0], wave[0][0] + 1600, '冲击波')
      }
  }
  const numbers = a.numbers.slice().sort((x, y) => x.number - y.number)
  const first = hits('BAE3')[0]?.[0] ?? m.waves[0]?.[0]
  const rot = rotation(m.waves, first)
  if (rot)
    emit(
      first,
      '究极冲击波',
      marks[rot.start] +
        ' → ' +
        marks[(rot.start + rot.dir + 8) % 8] +
        (rot.dir === 1 ? ' 顺时针' : ' 逆时针'),
    )
  if (numbers.length) {
    const route = rules && rot ? marks[(rot.start + 4) % 8] + (rot.dir === 1 ? '逆' : '顺') : ''
    entry(
      Math.max(...numbers.map((n) => n.t)),
      '麻将点名',
      (route ? '1麻 ' + route + ' · ' : '') + numbers.map((n) => n.number + byId(n.id)?.job).join('  '),
    )
    for (const n of numbers) {
      const hit = hits('BAE4').find((h) => target(h) === n.id)
      const t = hit?.[0] ?? n.t + 14500
      const { hint, wrong, actual } = rules ? mahjong(rot, marks, n, byId(n.id), t, oct) : { hint: '' }
      badge(n.id, n.t, t + 1200, String(n.number), false, hint)
      if (!hit) continue
      emit(
        t,
        '麻将 ' + n.number + ' · 究极冲击波',
        name(n.id) + ' ' + hint + (wrong ? ' · 实际在' + actual : ''),
        wrong,
      )
    }
  }
  const defense =
    /铁壁|死斗|神圣领域|行尸走肉|死而不僵|复生|超火流星|极致防御|暗影卫|弃明投暗|至黑之夜|献奉|干预|圣盾阵|血气|战栗|戮罪|星云|刚玉|勇猛|壁垒|庇护所|野战治疗阵|节制|守护之光|命运之轮|防守之桑巴|暗黑布道|终极堡垒|坚守|暗影墙|暗黑传教士|鼓舞|海马盾|整体盾|原初大地|泛输血|泛血印/
  const waves = group(hits('BB0C'), 5000)
  waves.forEach((rows, i) => {
    rows.forEach((h, j) => {
      const t = h[0],
        id = target(h),
        b = byId(id)
      if (!b) return
      const notes = rules ? checkThunder(waves, i, j, id, target, b.job, rules.thunder) : []
      const fatal = rules && m.falls.some(
        ([s, d]) =>
          id === d &&
          s >= t &&
          s - t < 1800 &&
          !p.hits.some((r) => target(r) === id && r[0] > t && r[0] < s && r[1] !== 'BB0C'),
      )
      if (fatal) notes.push('暴雷致死')
      const mit = unique(
        b.buffs.filter(([s, u, n]) => s <= t && t < u && defense.test(n)).map((v) => v[2]),
      )
      emit(
        t,
        '暴雷 ' + (i + 1) + ' · ' + (j + 1) + ' 段',
        [name(id), ...notes, mit.join('、') || (fatal ? '未记录到个人减伤' : '')]
          .filter(Boolean)
          .join(' · '),
        !!notes.length,
      )
      badge(id, t, t + 1800, '暴雷')
    })
  })
}
