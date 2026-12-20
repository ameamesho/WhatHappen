import { slapLabels } from '../mechanics/kefka.mjs'
const near = (track, t, limit = 800) =>
  track
    .filter((v) => Math.abs(v[0] - t) <= limit)
    .sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0]
// Each BAEB packet is one blade. Packet order and the first target are arbitrary.
function checkSlap(skill, wave, party, target, name, emit) {
  const t = wave[0][0]
  const stack = skill === 'BAEA'
  const title = slapLabels[skill]
  const recipients = new Set(wave.map(target))
  const missing = party.filter((a) => !recipients.has(a.id))
  const notes = []
  if (party.length === 8 && missing.length)
    notes.push((stack ? '未分摊 ' : '未命中 ') + missing.map((a) => name(a.id)).join('、'))
  if (stack) {
    emit(
      t,
      title,
      recipients.size + ' 人分摊' + (notes.length ? ' · ' + notes.join(' / ') : ''),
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

export function assessP3({p, party, badge, group, sets, m, byId, name, target, hits, emit, water, avoid, unique}) {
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
  for (const [t, id, packet, hp] of m.quakes) {
    const set = sets.findLast((s) => s[0][0] <= t)
    if (!set || !byId(id)) continue
    const start = set[0][0]
    const trigger = p.encounter.states.find(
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

export function checkThunder(waves, i, j, id, target, job, singleRounds) {
  const rows = waves[i]
  const single = singleRounds.includes(i + 1)
  const same = rows.length === 2 && target(rows[0]) === target(rows[1])
  const notes = []
  if (!['骑', '战', '暗', '绝'].includes(job)) notes.push('非坦克命中')
  if (j === 1 && rows.length === 2 && same !== single)
    notes.push(single ? '两段应由同一坦克承受' : '同一坦克承受两段')
  if (
    i === 3 && single && singleRounds.includes(1) &&
    !j &&
    id === target(waves[0][0]) &&
    waves[0].length === 2 &&
    id === target(waves[0][1])
  )
    notes.push('与第1轮为同一坦克')
  return notes
}

export function mahjong(rot, marks, n, player, t, oct) {
  if (!rot) return { hint: '', wrong: false }
  const start = (rot.start + 12 - rot.dir * (n.number - 1)) % 8
  const hint = marks[start] + (rot.dir === 1 ? '逆' : '顺')
  const v = near(player?.track || [], t)
  let wrong = false,
    actual = ''
  if (rot && v && Math.hypot(v[1] - 100, v[2] - 100) > 1) {
    const angle = oct(v[1], v[2]),
      delta = Math.abs(angle - start + rot.dir / 2)
    wrong = Math.min(delta, 8 - delta) > 0.5
    actual = marks[Math.floor(angle)] + '和' + marks[(Math.floor(angle) + 1) % 8] + '之间'
  }
  return { hint, wrong, actual }
}
