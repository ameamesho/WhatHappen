import assert from 'node:assert/strict'
import fs from 'node:fs'
import { phaseReport } from '../adapters/fflogs-fight.mjs'
import { connect, readReport } from '../adapters/fflogs.mjs'
import { clip } from '../replay.mjs'
const p4Review = d => phaseReport(d, 4)
const d = process.argv[2]
  ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
  : await readReport(await connect(), 'https://cn.fflogs.com/reports/ExampleReport001', {
      fight: 13,
      phase: 4,
    })
const r = p4Review(d)
const share = clip(r, true)
assert.equal(share.from, d.start)
assert.equal(share.phases[0][1], 4)
assert.equal(share.party.length, 8)
assert.ok(share.party.every((a) => a.name === a.role && !a.id && a.track.length))
const timers = share.badges.filter((b) => b.timer)
assert.equal(timers.length, 28)
assert.equal(timers.filter((b) => b.label.startsWith('假')).length, 12)
assert.equal(timers.filter((b) => b.label.startsWith('动剑')).length, 8)
assert.equal(timers.filter((b) => b.label === '蓝').length, 6)
assert.equal(timers.filter((b) => b.label === '紫').length, 2)
const ticks = share.events.filter((e) => e.cross)
assert.equal(ticks.length, 3)
assert.ok(ticks.every((e) => !e.warn && e.checks.length === 8))
assert.ok(ticks.slice(1).every((e) => e.detail.includes('1/1/3/3') && e.checks.every((b) => b.known)))
function simulate(change) {
  const x = structuredClone(d)
  change(x.events)
  return p4Review(x)
}
const mask = (es) => es.find((e) => e.abilityGameID === 1002056 && e.extraInfo === 0x461)
const flip = (es) => {
  es.find((e) => e.type === 'calculateddamage' && e.abilityGameID === 0xbb1b).targetResources.x = 11100
}
assert.match(simulate(flip).events.find((e) => e.cross && e.warn).detail, /假水.*应去D分散，实际B/)
const missing = simulate((es) => {
  for (const e of es) if (e.abilityGameID === 1002056) delete e.extraInfo
  flip(es)
})
assert.equal(missing.badges.filter((b) => b.timer && b.label.startsWith('？')).length, 20)
assert.ok(!missing.events.some((e) => e.cross && e.warn))
const changed = simulate((es) => {
  mask(es).extraInfo = 0x462
})
assert.ok(changed.badges.some((b) => b.label === '静剑·短'))
const early = simulate((es) => {
  const e = es.find((e) => e.abilityGameID === 1000000 + 0x15a7 && e.type === 'removedebuff')
  e.timestamp -= 5000
  es.sort((a, b) => a.timestamp - b.timestamp)
})
assert.ok(early.badges.some((b) => b.label === '假眼·短' && b.end - b.start < 56000))
const death = simulate((es) => {
  const hit = es.find(
    (e) => e.type === 'calculateddamage' && e.abilityGameID === 0xbb19 && e.targetID === 6,
  )
  es.push(
    { ...hit, abilityGameID: 0xbb15 },
    { ...hit, abilityGameID: 0xbb15, type: 'damage', timestamp: hit.timestamp + 600 },
  )
  es.sort((a, b) => a.timestamp - b.timestamp)
})
assert.equal(death.events.filter((e) => e.cross && e.warn).length, 1)
assert.match(death.events.find((e) => e.cross && e.warn).detail, /动剑应动.*命中×1/)
console.log(
  'PASS FFLogs P4 大十字 28 个标签、24 人次核对、缺参、模拟错位、真假切换、提前移除、伤害去重及匿名',
)
