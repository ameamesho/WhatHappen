import assert from 'node:assert/strict'
import fs from 'node:fs'
import { phaseReport } from '../adapters/fflogs-fight.mjs'
import { clip } from '../replay.mjs'
import { connect, readReport } from '../adapters/fflogs.mjs'
const p3Review = d => phaseReport(d, 3)
const d = process.argv[2]
  ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
  : await readReport(await connect(), 'https://cn.fflogs.com/reports/ExampleReport001', {
      fight: 13,
      phase: 3,
    })
const r = p3Review(d)
const share = clip(r, true)
assert.equal(share.from, d.start)
assert.equal(share.origin, 'fflogs')
assert.equal(share.party.length, 8)
assert.ok(share.party.every((a) => a.track.length > 0 && a.name === a.role && !a.id))
assert.equal(share.badges.filter((b) => /^[1-8]$/.test(b.label)).length, 8)
assert.equal(share.holes.length, 12)
assert.equal(share.holes.flatMap((h) => h.links).length, 29)
assert.equal(share.holes.flatMap((h) => h.impacts).length, 24)
const ticks = share.events.filter((e) => e.lines)
assert.equal(ticks.length, 10)
assert.ok(ticks.every((e) => !e.warn && !e.reason))
assert.equal(
  ticks.flatMap((e) => e.lines).filter((l) => l.confirmed && !l.unknown && !l.mismatch).length,
  24,
)
assert.deepEqual(
  ticks[5].lines.map((l) => l.direction),
  ['南', '西', '东'],
)
assert.equal(share.events.filter((e) => /^暴雷 .*段$/.test(e.title)).length, 10)
console.log('PASS FFLogs P3 登录后报告格式、头标、坐标、黑洞方向、24 次接线、匿名回放')
