import { towerPlan } from './umad-p2.mjs'
import { umadChapters } from './umad-chapters.mjs'
import { collect, analyze } from './dancing.mjs'
import { rememberWave } from './umad-roles.mjs'
const targets = {
  1: [[19504, '凯夫卡']],
  2: [[19506, '凯夫卡']],
  3: [
    [19509, '艾克斯迪司'],
    [19508, '卡奥斯'],
  ],
  4: [[18475, '凯夫卡']],
  5: [[19511, '凯夫卡']],
}
export function umadTarget(phase, npc, name) {
  const list = targets[phase] || []
  const order = list.findIndex(([id, label]) => (npc ? id === npc : label === name))
  if (order >= 0) return { name: list[order][1], order }
}
const kinds = { BAC0: '分摊', BAC1: '分散', BAC2: '扇形', BABE: '光之波动' }
export default {
  id: 'umad',
  rememberRoles: rememberWave,
  healthTarget: umadTarget,
  // Grand Cross is cast by an off-field boss with no target ring.
  castBoss: (x) => x[3] === '新生艾克斯迪司' || x[3] === 'Neo Exdeath',
  match: (z) => z.id === '553' || /妖星乱舞绝境战|Dancing Mad/i.test(z.name),
  center: [100, 100],
  radius: 20,
  spawn(p, x, t) {
    const phase =
      { 103699: 2, 103686: 2, 103689: 3, 103688: 3, 103696: 4, 103687: 4 }[parseInt(x[10], 16)] ||
      (/Ultima Kefka|神凯夫卡/.test(x[3]) ? 5 : 0)
    if (phase > p.phases.at(-1)[1]) p.phases.push([t, phase])
  },
  analyze,
  chapters: umadChapters,
  event(p, k, x, t) {
    collect(p, k, x, t)
    if (p.phases.at(-1)[1] !== 2) return
    if (k === '257' && x[3] === '00020001' && /^0[1-8]$/.test(x[4])) {
      const angle = ((+x[4] - 1) * Math.PI) / 4
      if (
        p.towers.some(
          (b) =>
            Math.abs(b.start - t) < 500 &&
            Math.hypot(b.x - 100 - 8 * Math.sin(angle), b.y - 100 + 8 * Math.cos(angle)) < 0.2,
        )
      )
        return
      p.towers.push({
        start: t,
        end: t + 10150,
        x: 100 + 8 * Math.sin(angle),
        y: 100 - 8 * Math.cos(angle),
      })
    }
    if ((k === '21' || k === '22') && (x[4] === 'BABE' || x[4] === 'BABF')) {
      const burst = x[4] === 'BABF'
      const x0 = +x[40],
        y0 = +x[41]
      if (!(Math.abs(Math.hypot(x0 - 100, y0 - 100) - 8) < 0.2)) return
      // BABF follows the same tower's BABE by about 1.07 s. Match by position,
      // even if the next pair is already visible or 257 was missed.
      let tower = p.towers.findLast(
        (b) => Math.abs(b.end - (burst ? t - 1070 : t)) < 500 && Math.hypot(b.x - x0, b.y - y0) < 0.2,
      )
      if (!tower && !burst) {
        tower = { start: Math.max(p.phases.at(-1)[0], t - 10150), end: t, x: x0, y: y0 }
        p.towers.push(tower)
      }
      if (!tower) return
      if (burst) tower.burst = true
      else {
        if (!tower.resolved) {
          tower.end = t
          tower.resolved = true
        }
        // BABE target count includes a real zero for an empty tower.
        if (/^[0-8]$/.test(x[46])) tower.count = +x[46]
        const slot = p.party?.findIndex((a) => a.id === x[6])
        if (slot >= 0) {
          const members = (tower.members ??= [])
          if (!members.includes(slot)) members.push(slot)
        }
      }
    }
  },
  review(p, party = [], badges = []) {
    const events = [],
      groups = new Map()
    for (const [t, id, name, source, target, seq] of p.hits) {
      const label = kinds[id] || name
      if (!kinds[id]) continue
      const key = id + '-' + (seq || source + '-' + Math.round(t / 50))
      if (!groups.has(key)) groups.set(key, { t, id, label, targets: new Set() })
      groups.get(key).targets.add(target)
    }
    let wave
    for (const g of groups.values()) {
      if (!wave || g.t - wave.t > 180 || wave.id !== g.id) {
        wave = { t: g.t, id: g.id, label: g.label, targets: [], n: 0 }
        events.push(wave)
      }
      wave.n++
      wave.targets.push(...g.targets)
    }
    const result = events.map(({ t, label, n, targets }) => {
      const repeat = [...new Set(targets.filter((v, i) => targets.indexOf(v) !== i))]
      const jobs = (ids) => ids.map((i) => p.party[i].job).join('、')
      const detail = repeat.length
        ? '重复命中 ' + jobs(repeat)
        : targets.length <= 4
          ? jobs(targets)
          : targets.length + ' 人'
      return { t, title: label + (n > 1 ? ' ×' + n : ''), detail, warn: !!repeat.length }
    })
    const waves = []
    for (const b of [...(p.towers ?? [])].sort((a, b) => a.end - b.end)) {
      if (!waves.length || b.end - waves.at(-1)[0].end > 500) waves.push([])
      waves.at(-1).push(b)
    }
    let previous, firstBurst
    for (const [i, wave] of waves.entries()) {
      if (!wave.some((b) => b.resolved || b.burst)) continue
      const t = Math.max(...wave.map((b) => b.end))
      if (t > p.end) continue
      const direction = (b) =>
        ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][
          (Math.round((Math.atan2(b.x - 100, 100 - b.y) * 4) / Math.PI) + 8) % 8
        ]
      const tags = badges.filter((a) => a.p2 && a.start <= t && t < a.end && a.action === '踩塔')
      const round = tags[0]?.round || i + 1
      const label = (a) => a.role + '·' + a.job
      const expected = party.filter((a) => tags.some((b) => b.role === a.role))
      if (firstBurst != null) {
        result.push({
          t,
          title: '第' + round + '轮塔',
          detail: '首次炸塔后，跳过判定',
          towerWave: true,
          afterBurst: true,
        })
        continue
      }
      const warn = wave.some((b) => b.burst)
      if (warn) firstBurst = t
      const assigned = towerPlan(p, party, wave, tags, previous)
      previous = { round, wave }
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
      const actual = wave
        .map((b) => {
          const players = (b.members || [])
            .map((slot) => party.find((a) => a.id === p.party[slot].id))
            .filter(Boolean)
          const n = b.count
          const reason = !b.burst
            ? ''
            : n == null
              ? '炸塔'
              : n === 0
                ? '空塔'
                : n < 2
                  ? '少踩'
                  : n > 2
                    ? '多踩'
                    : '炸塔'
          const count = n == null ? '人数未知' : n + '/2'
          const names = players.map(label)
          if (n > players.length) names.push('记录不全')
          return direction(b) + '塔 ' + reason + count + (names.length ? ' ' + names.join('、') : '')
        })
        .join(' ｜ ')
      const detail = [correction, plan, actual].filter(Boolean).join('　')
      result.push({
        t,
        title: '第' + round + '轮塔',
        detail,
        plan,
        actual,
        correction,
        towerWave: true,
        warn,
      })
    }
    if (firstBurst != null) {
      const end = waves.at(-1)[0].end + 1800
      for (const e of result)
        if (!e.towerWave && e.t > firstBurst && e.t <= end) {
          e.afterBurst = true
          e.warn = false
        }
    }
    return result
  },
}
