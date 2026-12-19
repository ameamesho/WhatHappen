import assert from 'node:assert/strict'
import { command } from '../adapters/commands.mjs'
import { readReport } from '../adapters/fflogs.mjs'
const url = 'https://cn.fflogs.com/reports/ExampleReport002'
const link = url + '?fight=51&type=damage-done'
assert.deepEqual(command('/复盘 监听 ' + link), { op: 'watch', source: 'fflogs', url })
assert.deepEqual(command('/复盘 单把 ' + link), { op: 'render', source: 'fflogs', url, fight: 51 })
assert.deepEqual(command('/复盘 回放 ' + link), { op: 'detail', source: 'fflogs', url, fight: 51 })
assert.deepEqual(command('/复盘 回放'), { op: 'detail' })
assert.equal(command('/复盘 单把 ' + url).fight, undefined)
assert.equal(command('/复盘 回放 ' + url + '#fight=51').fight, 51)
assert.throws(() => command('/复盘 单把 ' + url + '?fight=hello'))
assert.throws(() => command('/复盘 单把'))
const query = async (_, v) =>
  v.ids
    ? { events: { data: [] } }
    : {
        fights: [
          { id: 51, encounterID: 1085, startTime: 1, endTime: 2 },
          { id: 54, encounterID: 4902, startTime: 3, endTime: 4 },
        ],
        masterData: { actors: [] },
      }
for (const input of [url, link])
  assert.equal((await readReport(query, input, { encounter: 1085 })).fight.id, 51)
await assert.rejects(readReport(query, url + '?fight=54', { encounter: 1085 }), /不属于绝妖星/)
console.log('PASS 统一指令、链接参数、混合副本、指定场次防串场')
