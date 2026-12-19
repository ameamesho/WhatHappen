import assert from 'node:assert/strict'
import fs from 'node:fs'
import { collectP3, rotation } from '../plugins/UMAD/mechanics/umad-p3.mjs'
import { analyze, collect } from '../plugins/UMAD/mechanics/dancing.mjs'
import { Source } from '../source.mjs'
import { review } from '../core.mjs'
import { reportFight } from '../adapters/fflogs-fight.mjs'
assert.deepEqual(
  rotation(
    [
      [2000, 0],
      [4000, 7],
    ],
    0,
  ),
  { dir: -1, start: 1 },
)
assert.equal(
  rotation(
    [
      [0, 0],
      [2000, 4],
    ],
    0,
  ),
  undefined,
)
const party = ['战', '骑', '僧'].map((job, i) => ({
  id: '100' + i,
  role: ['MT', 'ST', 'D1'][i],
  job,
  buffs: [],
  track: [[0, 100, 110, 0, 100]],
}))
const p = {
  party,
  phases: [[0, 3]],
  start: 0,
  end: 100000,
  hits: [],
  signs: [],
  deaths: [],
  bosses: [],
  casts: [],
  marks: [],
}
collect(p, '21', { 2: '400', 4: 'BAF3', 6: '1002' }, 1000)
const a = p.encounter
const record = (k, x, t) => collectP3(a, k, x, t)
const hit = (t, k, i) => p.hits.push([t, k, '', '400', i])
hit(1000, 'BAF3', 2)
hit(2000, 'BB01', 2)
hit(3000, 'BB0C', 0)
hit(6000, 'BB0C', 1)
hit(12000, 'BB0C', 0)
hit(15000, 'BB0C', 0)
party[0].buffs.push([14000, 17000, '铁壁', '1-0'])
record('25', { 2: '1000' }, 15500)
record('21', { 4: 'BD66', 6: '1001', 24: 99, 25: 100 }, 17000)
record('21', { 4: 'BB13', 6: '1002', 30: 100, 31: 110, 33: 0, 40: 100, 41: 100 }, 18000)
party[2].buffs.push([16000, 18500, '混沌之逆风', '643-0'])
record('264', { 3: 'BAE3', 9: '0' }, 19000)
record('264', { 3: 'BAE3', 9: '-0.785' }, 21000)
a.numbers.push({ id: '1000', number: 1, t: 22500 })
hit(23000, 'BAE4', 0)
party[0].track.push([23000, 100, 80, 0, 100])
a.holes.push({ start: 30000, links: [], hits: [] })
record('37', { 2: '1000', 4: 'a', 5: 40 }, 31000)
record('37', { 2: '1000', 4: 'b', 5: 50 }, 31500)
record('21', { 4: 'BAFA', 6: '1000', 44: 'c', 24: 50 }, 32000)
record('37', { 2: '1000', 4: 'c', 5: 1 }, 32500)
a.states.push({ key: '154D', id: '1000', t: 32500 })
const result = analyze(p, party)
const messages = result.events
  .filter((e) => e.warn)
  .map((e) => e.title + ' ' + e.detail)
  .join('\n')
for (const re of [
  /混沌之炎.*应为 2/,
  /诅咒敕令.*僧/,
  /同一坦克承受两段.*暴雷致死.*铁壁/,
  /两段应由同一坦克/,
  /真空波.*应面对/,
  /白洞.*99\/100/,
  /麻将 1.*C逆.*实际/,
  /地震触发死超.*109.*10/,
])
  assert.match(messages, re)
a.p3.hp.at(-1)[2] = 2
assert.ok(!analyze(p, party).events.some((e) => e.title.includes('地震触发死超')))
console.log('PASS P3 模拟错位、暴雷、面向、白洞、地震死超和血量变化')
{
  const team = [...'战骑白学僧舞召盘'].map((job, i) => ({
    id: String(i),
    job,
    role: ['MT', 'ST', 'H1', 'H2', 'D1', 'D2', 'D3', 'D4'][i],
    buffs: [],
    track: [],
  }))
  const fight = { ...p, party: team, hits: [] }
  collect(fight, '21', { 2: '400', 4: 'BAEA' }, 1000)
  const slap = (skill, packets) => {
    fight.hits = packets.flatMap((ids, packet) => ids.map((i) => [1000, skill, '', '400', i, packet]))
    return analyze(fight, team).events.find((e) => e.title.includes('耳光'))
  }
  assert.ok(
    !slap('BAEB', [
      [4, 5, 6, 7],
      [2, 3],
      [0, 1],
    ]).warn,
  )
  assert.match(
    slap('BAEB', [
      [0, 2],
      [1, 3],
      [4, 5, 6, 7],
    ]).detail,
    /混刀 MT·战、H1·白/,
  )
  assert.match(
    slap('BAEB', [
      [0, 1, 2],
      [2, 3],
      [4, 5, 6, 7],
    ]).detail,
    /重复命中 H1·白/,
  )
  assert.match(slap('BAEA', [[0, 1, 2, 3, 4, 5, 6]]).detail, /未分摊 D4·盘/)
  assert.ok(!slap('BAEA', [[0, 1, 2, 3, 4, 5, 6, 7]]).warn)
  console.log('PASS 左耳光缺人、右耳光混刀及重复命中')
}
for (const path of process.argv.slice(2)) {
  const ff = path.endsWith('.json')
  let fights
  if (ff) fights = [reportFight(JSON.parse(fs.readFileSync(path)))]
  else {
    const s = new Source(path)
    s.read()
    fights = s.engine.history.filter((q) => q.encounter?.numbers.length)
  }
  let count = 0
  for (const q of fights) {
    const r = review(q, true, 'test-p3')
    const slaps = r.events.filter((e) => /^[左右]耳光/.test(e.title))
    assert.equal(slaps.length, !ff && q.no === 3 ? 2 : 3)
    assert.ok(slaps.every((e) => !e.warn && !e.detail.includes('缺少')))
    const mj = r.badges.filter((b) => b.route)
    assert.equal(mj.length, 8)
    assert.equal(new Set(mj.map((b) => b.route)).size, 8)
    assert.ok(!r.events.some((e) => e.warn && e.title.startsWith('麻将 ')))
    if (!ff && q.no === 1)
      assert.ok(
        r.events.some(
          (e) =>
            e.warn &&
            e.title === '聚爆 · 冲击波' &&
            e.detail.includes('ST·骑') &&
            e.t - q.start === 676287,
        ),
      )
    if (q.outcome === '完成') {
      assert.deepEqual(
        r.events.filter((e) => e.p3 && e.warn),
        [],
      )
      assert.equal(mj[0].route, ff ? '1顺' : '2逆')
      assert.equal(
        r.events.filter((e) => e.p3 && ['混沌之水', '混沌之炎', '海啸', '烈焰'].includes(e.title))
          .length,
        4,
      )
    }
    count += mj.length
  }
  console.log('PASS', ff ? 'FFLogs' : 'ACT', fights.length, '把', count, '个麻将站位')
}
