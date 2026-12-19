import assert from 'node:assert/strict'
import { umadChapters } from '../plugins/UMAD/mechanics/umad-chapters.mjs'
import { clip } from '../replay.mjs'

const p = {
  start: 0, end: 500000, at: 500000,
  phases: [1,2,3,4,5].map(n => [100000 * (n - 1), n]),
  casts: [[201000, '', 'Vacuum Wave'], [350000, '', '魔法放出'],
    [410000, '', '癫狂交响曲'], [420000, '', '三星'], [480000, '', '癫狂交响曲']],
  hits: [[202000, 'BAF8'], [202050, 'BAF8']],
  encounter: { holes: [230000,230080,240000,260000,270000].map(start => ({start})) },
  events: [[20000,'连环环陷阱 1'], [40000,'连环环陷阱 2'], [60000,'传送 1'],
    ...Array.from({length:8}, (_,i) => [110000 + i * 10000, '光之波动 ×2']),
    [320000,'水雷 1'], [340000,'水雷 2']].map(([t,title]) => ({t,title})),
  aoes: [{side:'生侧',start:301000,hit:310000}, {skill:'BB24',start:350000,hit:360000}],
  badges: [], party: [], signs: [], anchors: [], holes: [], marks: [], bosses: [], towers: [],
}
p.chapters = umadChapters(p, p.events, p.aoes, p.badges)
assert.deepEqual(p.phases.map(([,n]) => p.chapters.filter(c => c.phase === n).length), [3,8,6,4,3])
assert.deepEqual(p.chapters.map(c => c.t), [
  10000,30000,60000,110000,120000,130000,140000,150000,160000,170000,180000,
  201000,202350,230000,240000,260000,270000,301000,315000,335000,358000,410000,420000,480000,
])
assert.deepEqual(clip(p).chapters.map(c => c.label), ['癫狂2'])
const phase = clip({...p,from:300000},true)
assert.equal(phase.at,300000)
assert.equal(phase.phases[0][1],4)
assert.equal(phase.chapters[0].label,'鸳鸯锅')
assert.equal(clip({...p,from:150000},true).chapters[0].label,'第5轮塔')
assert.deepEqual(umadChapters({...p, end: 5000}, [], [], []), [])
console.log('PASS 24 个节点、截取边界、缺失事件、原始轮次')

