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
const near = (track, t, limit = 800) =>
  track
    .filter((v) => Math.abs(v[0] - t) <= limit)
    .sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0]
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

// Each BAEB packet is one blade. Packet order and the first target are arbitrary.
function checkSlap(skill, wave, party, target, name, emit) {
  const t = wave[0][0]
  const stack = skill === 'BAEA'
  const title = stack ? '左耳光 · 八人分摊' : '右耳光 · 职能刀'
  const recipients = new Set(wave.map(target))
  const missing = party.filter((a) => !recipients.has(a.id))
  const notes = []
  if (party.length === 8 && missing.length)
    notes.push((stack ? '未分摊 ' : '未命中 ') + missing.map((a) => name(a.id)).join('、'))
  if (stack) {
    emit(
      t,
      title,
      '奶妈点名 · ' + recipients.size + ' 人分摊' + (notes.length ? ' · ' + notes.join(' / ') : ''),
      !!notes.length,
    )
    return
  }
  const blades = new Map()
  for (const h of wave) {
    const packet = h[5]
    if (packet == null || packet === '') {
      emit(t, title, '缺少分刀记录，无法核对分组')
      return
    }
    if (!blades.has(packet)) blades.set(packet, new Set())
    blades.get(packet).add(target(h))
  }
  const duty = (a) => ('战骑暗绝'.includes(a.job) ? 'T' : '白学贤星'.includes(a.job) ? 'H' : 'D')
  const groups = [...blades.values()].map((ids) => party.filter((a) => ids.has(a.id)))
  const repeated = party.filter((a) => groups.filter((g) => g.includes(a)).length > 1)
  if (repeated.length) notes.push('重复命中 ' + repeated.map((a) => name(a.id)).join('、'))
  for (const g of groups) {
    if (new Set(g.map(duty)).size > 1) notes.push('混刀 ' + g.map((a) => name(a.id)).join('、'))
  }
  if (groups.length !== 3) notes.push('记录到 ' + groups.length + ' 刀')
  else if (
    !notes.length &&
    party.length === 8 &&
    !Object.entries({ T: 2, H: 2, D: 4 }).every(([role, n]) =>
      groups.some((g) => g.length === n && g.every((a) => duty(a) === role)),
    )
  )
    notes.push('分组不符 ' + groups.map((g) => g.map((a) => name(a.id)).join('、')).join(' / '))
  emit(
    t,
    title,
    notes.join(' / ') || (party.length === 8 ? '双 T · 双 H · 四 DPS' : '小队记录不全'),
    !!notes.length,
  )
}

export function checkP3(p, party, entry, badge, group, sets) {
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
    entry(t, title, detail, { p3: true, warn, ...extra })
  for (const k of ['BAEA', 'BAEB'])
    for (const wave of group(hits(k), 500)) checkSlap(k, wave, party, target, name, emit)
  for (const [k, [label, count]] of Object.entries(water)) {
    const rows = hits(k)
    for (const wave of group(
      m.elements.filter((r) => r[1] === k),
      600,
    )) {
      const t = wave[0][0],
        ids = unique(rows.filter((r) => Math.abs(r[0] - t) < 600).map(target))
      if (!ids.length && p.end < t + 600) continue
      emit(
        t,
        label,
        ids.length +
          ' 人 ' +
          ids.map(name).join('、') +
          (ids.length === count ? '' : ' · 应为 ' + count + ' 人'),
        ids.length !== count,
      )
    }
  }
  for (const [k, label] of Object.entries(avoid))
    for (const wave of group(hits(k), 500)) {
      if (k === 'BAFF')
        for (const id of unique(wave.map(target))) badge(id, wave[0][0], wave[0][0] + 1600, '冲击波')
      emit(wave[0][0], label, unique(wave.map(target)).map(name).join('、') + ' 命中', true)
    }
  for (const wave of group(m.white)) {
    const bad = wave.filter((r) => byId(r[1]))
    if (bad.length)
      emit(
        bad[0][0],
        '白洞 · 未满血',
        bad.map(([, id, h, max]) => name(id) + ' ' + h + '/' + max).join('、'),
        true,
      )
  }
  const wind = m.winds[0]
  if (wind) {
    const [t, , x, y] = wind,
      bad = []
    for (const b of party) {
      const state = b.buffs.find((v) => v[0] <= t && v[1] >= t - 200 && /^64[23]-/.test(v[3]))
      if (!state) continue
      const row = m.winds.find((r) => r[1] === b.id)
      const v = row ? [t, ...row.slice(4)] : near(b.track, t, 300)
      if (!v || !Number.isFinite(v[3]) || Math.hypot(x - v[1], y - v[2]) < 0.2) continue
      const face = state[3].startsWith('643-')
      // Web snapshots can straddle a last-moment turn. A facing change
      // across the hit leaves the actual check ambiguous.
      const wrong = (s) => Math.cos(s[3] - Math.atan2(x - s[1], y - s[2])) * (face ? 1 : -1) < 0
      if (p.origin === 'fflogs' && !row && v[0] !== t) {
        const other = v[0] < t ? b.track.find((s) => s[0] >= t) : b.track.findLast((s) => s[0] <= t)
        if (!other || Math.abs(other[0] - t) > 400 || !wrong(other)) continue
      }
      if (wrong(v))
        bad.push(name(b.id) + (face ? ' 应面对' : ' 应背对'))
    }
    emit(t, '真空波', bad.length ? bad.join('、') + ' 艾克斯迪司' : '击退判定', !!bad.length)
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
    const route = rot ? marks[(rot.start + 4) % 8] + (rot.dir === 1 ? '逆' : '顺') : ''
    entry(
      Math.max(...numbers.map((n) => n.t)),
      '麻将点名',
      (route ? '1麻 ' + route + ' · ' : '') + numbers.map((n) => n.number + byId(n.id)?.job).join('  '),
    )
    for (const n of numbers) {
      const hit = hits('BAE4').find((h) => target(h) === n.id)
      const t = hit?.[0] ?? n.t + 14500
      const start = rot ? (rot.start + 12 - rot.dir * (n.number - 1)) % 8 : null
      const hint = rot ? marks[start] + route.slice(1) : ''
      badge(n.id, n.t, t + 1200, String(n.number), false, hint)
      if (!hit) continue
      const v = near(byId(n.id)?.track || [], t)
      let wrong = false,
        actual = ''
      if (rot && v && Math.hypot(v[1] - 100, v[2] - 100) > 1) {
        const angle = oct(v[1], v[2]),
          delta = Math.abs(angle - start + rot.dir / 2)
        wrong = Math.min(delta, 8 - delta) > 0.5
        actual = marks[Math.floor(angle)] + '和' + marks[(Math.floor(angle) + 1) % 8] + '之间'
      }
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
    const single = i === 0 || i === 3
    const same = rows.length === 2 && target(rows[0]) === target(rows[1])
    rows.forEach((h, j) => {
      const t = h[0],
        id = target(h),
        b = byId(id)
      if (!b) return
      const notes = []
      if (!['骑', '战', '暗', '绝'].includes(b.job)) notes.push('非坦克命中')
      if (j === 1 && rows.length === 2 && same !== single)
        notes.push(single ? '两段应由同一坦克承受' : '同一坦克承受两段')
      if (
        i === 3 &&
        !j &&
        id === target(waves[0][0]) &&
        waves[0].length === 2 &&
        id === target(waves[0][1])
      )
        notes.push('与第1轮为同一坦克')
      const fatal = m.falls.some(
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
  for (const [t, id, packet, hp] of m.quakes) {
    const set = sets.findLast((s) => s[0][0] <= t)
    if (!set || !byId(id)) continue
    const start = set[0][0]
    const trigger = a.states.find(
      (b) => b.id === id && b.key === '154D' && b.t >= t - 100 && b.t - t < 1600,
    )
    if (!trigger) continue
    const ack = m.hp.find((v) => v[1] === id && v[3] === packet && v[0] >= t && v[0] - t < 1800)
    if ((ack?.[2] ?? hp) !== 1) continue
    if (!ack && hits('BAFC').some((h) => target(h) === id && Math.abs(h[0] - trigger.t) < 900)) continue
    let damage = 0,
      heal = 0
    const sum = (n) => {
      if (n > 0) heal += n
      else damage -= n
    }
    const end = ack?.[0] ?? t
    if (p.origin === 'fflogs') {
      for (const [s, d, v] of m.damage) if (s >= start && s <= end && d === id) sum(v)
    } else {
      const track = m.hp.filter((r) => r[1] === id && r[0] <= end)
      let last = byId(id).track.findLast((v) => v[0] <= start)?.[4]
      for (const [s, , value] of track)
        if (s >= start) {
          if (last != null) sum(value - last)
          last = value
        }
    }
    emit(
      end,
      '黑洞 ' + (sets.indexOf(set) + 1) + ' · 地震触发死超',
      name(id) + ' · 本轮掉血约 ' + damage + ' / 回血约 ' + heal,
      true,
      { since: start },
    )
  }
}
