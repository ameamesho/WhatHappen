import assert from 'node:assert/strict'
import { parseLink, readReport } from '../adapters/fflogs.mjs'
import { inspect } from '../fflogs.mjs'
const url = 'https://cn.fflogs.com/reports/ExampleReport001#fight=13'
assert.equal(parseLink(url).fight, '13')
assert.equal(parseLink(url.replace('#', '?')).fight, '13')
assert.throws(() => parseLink(url.replace('cn.fflogs.com', 'cn.fflogs.com.invalid')))
const meta = {
  fights: [
    { id: 12, encounterID: 0 },
    {
      id: 13,
      encounterID: 1085,
      kill: true,
      startTime: 1000,
      endTime: 6000,
      friendlyPlayers: [5, 9],
      phaseTransitions: [
        { id: 3, startTime: 2000 },
        { id: 4, startTime: 4000 },
      ],
    },
  ],
  masterData: {
    actors: [
      { id: 5, type: 'Player', subType: 'Monk' },
      { id: 9, type: 'NPC', gameID: 19512 },
    ],
  },
}
const query = async (q, v) => {
  if (q.includes('RaidScope')) return meta
  assert.deepEqual(v.ids, [13])
  assert.equal(v.end, 4000)
  assert.match(q, /includeResources:true/)
  if (v.start === 2000) return { events: { data: [], nextPageTimestamp: 2900 } }
  assert.equal(v.start, 2900)
  return {
    events: {
      nextPageTimestamp: null,
      data: [
        {
          timestamp: 2900,
          type: 'damage',
          sourceID: 9,
          targetID: 5,
          abilityGameID: 47868,
          targetResources: { x: 9500, y: 10000, facing: 0 },
          sourceResources: { x: 10000, y: 8300 },
        },
        { timestamp: 2950, type: 'headmarker', targetID: 5, markerID: 9 },
        { timestamp: 3000, type: 'cast', sourceID: 5, x: 123, y: 456 },
        { timestamp: 4000, type: 'death', targetID: 5 },
      ],
    },
  }
}
const result = inspect(await readReport(query, url, { phase: 3 }))
assert.equal(result.pages, 2)
assert.equal(result.eventCount, 3)
assert.equal(result.players.length, 1)
assert.equal(result.players[0].xyTimes, 1)
assert.equal(result.players[0].faceExample, 0)
assert.equal(result.mechanics[0].faceTimes, 0)
assert.equal(result.markerOrLinkCandidates.headmarker, 1)
assert.equal(result.blackHoleDamageRows[0].ms, 1900)
assert.equal((await readReport(query, url, { list: true }))[0].no, 1)
await assert.rejects(readReport(query, url, { phase: 5 }), /阶段/)
await assert.rejects(
  readReport(async (q, v) => (v.ids ? { events: { data: [], nextPageTimestamp: v.start } } : meta), url),
  /FFLogs 数据读取中断/,
)
console.log(
  'PASS 模拟数据：链接、战斗过滤、分阶段、空页续取、坐标与零面向、头标候选、黑洞伤害、分页保护',
)
