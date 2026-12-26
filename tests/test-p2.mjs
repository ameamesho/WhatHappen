import assert from 'node:assert/strict'
import fs from 'node:fs'
import { checkP2, collectP2, triangleHits } from '../plugins/UMAD/mechanics/umad-p2.mjs'
import { review } from '../core.mjs'
import { Source } from '../source.mjs'
import { reportFight } from '../adapters/fflogs-fight.mjs'

const roles = ['MT', 'ST', 'H1', 'H2', 'D1', 'D2', 'D3', 'D4']
const party = roles.map((role, id) => ({
  role,
  id: String(id + 1),
  job: '战骑白学忍舞僧黑'[id],
  track: [[91000, 103 + id, 104]],
  buffs: [[1600, 87000, '', '13D' + 'DDDCEEEC'[id] + '-0']],
}))
party[3].buffs[0][1] = 13800
party[3].buffs.push([13800, 87000, '', '13DD-0'])
const p = {
  phases: [[0, 2]],
  end: 92000,
  hits: [
    [0, 'BABC'],
    [13200, 'BABE'],
    [34300, 'BABE'],
    [91000, 'BACF', '', 'helper', 2],
  ],
  encounter: {},
}
function check() {
  const events = [],
    badges = []
  checkP2(p, party, (t, title, detail, opt) => events.push({ title, detail, ...opt }), badges)
  return { events, at: (t) => badges.filter((b) => b.start <= t && t < b.end) }
}
const { at, events } = check()
assert.deepEqual(events, [])
assert.equal(at(12000)[3].label, '分摊')
assert.equal(at(14000)[3].label, '分散')
assert.equal(at(14000)[3].group, 'A')
assert.equal(at(35000)[3].round, 4)
assert.equal(at(35000)[3].action, '闲人')
assert.equal(at(80000)[3].action, '踩塔')
;[party[2].role, party[3].role] = [party[3].role, party[2].role]
assert.equal(check().at(12000)[0].group, 'A')
party[3].buffs.shift()
assert.ok(
  check()
    .at(20000)
    .every((b) => !b.group && !b.action),
)
collectP2(p.encounter, '20', { 4: 'C487', 9: 100, 10: 100 }, 86000)
collectP2(p.encounter, '264', { 2: 'helper', 3: 'BACF', 10: '1' }, 91000)
assert.ok(!check().events[0].warn)
collectP2(p.encounter, '264', { 2: 'helper2', 3: 'BACF', 10: '5' }, 91000)
assert.match(check().events[0].detail, /D1·忍.*MT·战 5.0m.*ST·骑 5.7m.*D1·忍 8.1m/)
console.log('PASS P2 分组、换位、缺记录、点名与波及、双T距离')
{
  const a = { p2aoe: [] }
  const hit = { 2: '4001', 4: 'BAE0', 40: 100, 41: 90 }
  collectP2(a, '21', hit, 100)
  collectP2(a, '271', { 2: '4001', 6: 91.34, 7: 115 }, 900)
  collectP2(a, '261', ['261', '', 'Change', '4001', 'PosX', 100, 'PosY', 110], 600)
  collectP2(a, '21', hit, 1000)
  collectP2(a, '21', hit, 3000)
  collectP2(a, '261', ['261', '', 'Change', '4001', 'PosX', 100, 'PosY', 80], 4500)
  collectP2(a, '21', hit, 5000)
  collectP2(a, '21', hit, 7000)
  collectP2(a, '271', { 2: '4001', 6: 100, 7: 110 }, 6910)
  assert.deepEqual(triangleHits(a).map(r => [r.sx, r.sy]), [[91.34, 115], [100, 80], [100, 110]])
}
function checkTriangles(r) {
  const circles = r.aoes.filter(a => a.skill === 'BAE0')
  assert.equal(circles.length, 21)
  const waves = [0, 1, 2].map(i => circles.filter(a => Math.abs(a.hit - circles[0].hit - i * 2000) < 300))
  assert.deepEqual(waves.map(w => w.length), [9, 3, 9])
  assert.equal(new Set(circles.map(a => a.x + ',' + a.y)).size, 21)
  assert.ok(circles.every(a => a.r === 6 && [10, 17.32, 20, 5.77].some(d =>
    Math.abs(Math.hypot(a.x - 100, a.y - 100) - d) < 0.04)))
}
for (const file of process.argv.slice(2)) {
  const ff = file.endsWith('.json')
  let q
  if (ff) q = reportFight(JSON.parse(fs.readFileSync(file)))
  else {
    const s = new Source(file)
    s.read()
    q = s.engine.history.at(-1)
    for (const pull of s.engine.history.filter(v => v.phases.some(([, n]) => n === 3)))
      checkTriangles(review(pull, true, 'test-p2'))
  }
  const r = review(q, true, 'test-p2')
  checkTriangles(r)
  if (!ff && q.no === 12) {
    const first = r.aoes.filter(a => a.skill === 'BAE0' && a.start <= q.start + 365000)
    assert.equal(first.length, 9)
    assert.ok(first.every(a => a.y >= 100))
  }
  const at = (sec) =>
    r.badges.filter((b) => b.p2 && b.start <= q.start + sec * 1000 && b.end > q.start + sec * 1000)
  for (const [i, sec] of [245, 255, 265, 275, 285, 295, 305, 318].entries()) {
    const tags = at(sec)
    assert.equal(tags.length, 8)
    assert.ok(tags.every((b) => b.round === i + 1))
    assert.equal(tags.filter((b) => b.action === '踩塔').length, 4)
    assert.deepEqual(
      tags.filter((b) => b.group === 'A').map((b) => b.role),
      ff ? ['ST', 'H2', 'D1', 'D3'] : ['ST', 'H2', 'D2', 'D4'],
    )
  }
  assert.equal(at(318).filter((b) => b.label === '无').length, 4)
  assert.equal(at(330).length, 0)
  assert.ok(r.events.some((e) => e.title === '破坏之翼·远近点名'))
  console.log('PASS', ff ? 'FFLogs' : 'ACT', '通关八轮及远近点名')
}
