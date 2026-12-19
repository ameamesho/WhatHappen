import assert from 'node:assert/strict'
import fs from 'node:fs'
import { checkP1, collectP1 } from '../plugins/UMAD/mechanics/umad-p1.mjs'
import { Source } from '../source.mjs'
import { review } from '../core.mjs'
import { reportFight } from '../adapters/fflogs-fight.mjs'
const party = [...'战骑白学忍召舞黑'].map((job, i) => ({ job, id: '1000000' + i, track: [] }))
const ids = party.map((a) => a.id)
const check = (rows, extra = {}) => {
  const found = []
  const p = { phases: [[0, 1]], encounter: { p1Damage: rows, ...extra } }
  checkP1(
    p,
    party,
    (t, title, detail) => found.push(title + detail),
    () => {},
  )
  return found.join(' / ')
}
const h = (t, k, i, s = t) => [t, k, ids[i], s]
assert.equal(check([h(0, 'C403', 0), h(3100, 'C4E1', 0)]), '')
assert.match(check([h(0, 'C403', 0), h(3100, 'C4E1', 1)]), /1段 战.*2段 骑/)
assert.match(check([h(0, 'C403', 2), h(3100, 'C4E1', 2)]), /非坦克命中 白/)
const tank = [0, 2100, 4200].map((t) => h(t, 'C24B', 0))
assert.equal(check([...tank, ...tank.map(([t, k]) => h(t + 70000, k, 1))]), '')
assert.match(check([...tank.slice(0, 2), h(4200, 'C24B', 1)]), /3段 骑/)
const group = (k, packet) => ids.map((_, i) => h(100, k, i, packet))
assert.equal(check([...group('BAA2', 1), h(100, 'BAA2', 1, 1)]), '')
assert.match(check([...group('BAA2', 1), h(100, 'BAA2', 1, 2)]), /分散重叠骑 ×2/)
assert.match(check(group('BAA3', 1).slice(1)), /没来分摊 战/)
assert.equal(check(group('BAA3', 1).slice(1), { down: [[10, ids[0]]] }), '')
assert.equal(check([...group('BAAC', 1), ...group('BAAC', 2)]), '')
assert.match(check([...group('BAAC', 1), ...group('BAAC', 2).slice(1)]), /战 1\/2/)
const tower = [
  h(0, 'BAA8', 2, 1),
  h(0, 'BAA8', 2, 2),
  h(3700, 'BAAA', 4),
  h(3700, 'BAAA', 5),
  h(3700, 'BAAA', 6),
  h(3800, 'BAAB', 1),
]
const laserTargets = ids.slice(0, 4).map((id, i) => [0, 'beam' + i, id])
assert.match(check(tower), /波动炮重复命中白/)
assert.doesNotMatch(check(tower), /漏塔/)
assert.doesNotMatch(check(tower, { laserTargets: laserTargets.slice(0, 3) }), /漏塔/)
assert.match(check(tower, { laserTargets }), /未踩塔 黑/)
const a = {}
for (const k of ['BAB3', 'BAB4', 'BAA0', 'BA9B', 'BAAD', 'C622']) {
  collectP1(a, '22', { 2: '4000', 4: k, 6: ids[0], 8: k.startsWith('BAB') ? '1' : '750003' }, 20)
}
assert.equal(a.p1Damage, undefined)
for (const k of ['BAB3', 'BAB4', 'BA98', 'BA9E', 'BA9F', 'BAA1'])
  collectP1(a, '21', { 2: '4000', 4: k, 6: ids[1], 8: '750003' }, 30)
assert.match(check(a.p1Damage), /冰扇命中 骑.*雷条命中 骑.*圣母颂命中 骑.*懒惰的神气命中 骑/)
console.log('PASS P1 死刑、分散分摊、重力弹、回避与假预兆、原始点名不足不判漏塔')
for (const file of process.argv.slice(2)) {
  const fights = file.endsWith('.json') ? [reportFight(JSON.parse(fs.readFileSync(file)))] : []
  if (!fights.length) {
    const s = new Source(file)
    s.read()
    fights.push(...s.engine.history)
  }
  let issues = 0
  for (const p of fights) {
    const r = review(p, true, 'p1-test')
    const errors = r.events.filter((e) => e.p1)
    issues += errors.length
    if (p.outcome === '完成') assert.deepEqual(errors, [])
    for (const e of errors) assert.ok(e.warn && e.t < (p.phases[1]?.[0] ?? Infinity))
  }
  console.log('PASS', fights.length, '把，P1 提示', issues, '条')
}
