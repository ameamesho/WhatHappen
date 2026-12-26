import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import { CdpBrowser } from '../cdp-client.mjs'
import { isDeepStrictEqual } from 'node:util'

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-solutions-'))
process.env.RAIDSCOPE_STATE = process.env.RAIDSCOPE_GAME = process.env.RAIDSCOPE_CONNECTOR_DIR = temp
const { modules, pluginFor } = await import('../plugins.mjs')
const { activePlugins, manage } = await import('../plugin-store.mjs')
const { Source } = await import('../source.mjs')
const { review } = await import('../core.mjs')
const { phaseReport, reportFight } = await import('../adapters/fflogs-fight.mjs')
const { clip, html } = await import('../replay.mjs')
const read = file => fs.readFileSync(new URL(file, import.meta.url))
const patch = read('../examples/umad-patch.json')
const id = 'umad'
const slot = modules.indexOf(pluginFor(id))
const full = modules[slot]
const reload = async () => (await activePlugins()).find(p => p.id === id)
const apply = bytes => manage('patch', id, bytes)
const status = async () => (await manage('list')).plugins.find(p => p.manifest.id === id)
const encode = rules => Buffer.from(JSON.stringify({api:1,target:id,rules}))

function checkFacts(r) {
  assert.equal(r.mod, id)
  for (const e of r.events) {
    assert.ok(!e.warn && !e.lines && !e.checks && !e.plan && !e.correction && !e.afterBurst, e.title)
    assert.doesNotMatch(e.detail || '', /应去|应踩|判错|应为|应面对|应背对|应由|跳过判定|组参考/)
  }
  for (const b of r.badges)
    assert.ok(!b.route && !b.group && !b.action && !b.planned && !b.p5)
}

try {
  assert.equal(full.id, id)
  assert.equal((await status()).solution.enabled, true)
  await apply(patch)
  for (const bad of [Buffer.from('null'),Buffer.alloc(16385),Buffer.from('{"api":1,"target":"other","rules":{"thunder":[]}}'),
    ...[{}, {script:'x'}, {pairs:[]}, {cross:['A','B','C','C']}, {idleTower:'north'}, {thunder:[0]},
      {holes:{'2.2':[1,1,2]}}, {holes:{'4.3':[9]}}].map(encode)])
    await assert.rejects(apply(bad))
  assert.deepEqual((await status()).solution.overrides, ['holes'])
  const patched = await reload()
  await manage('mechanics',id)
  const bare = await reload()
  assert.equal(bare.inferRoles, undefined)
  await manage('disable',id)
  await manage('resetPatch',id)
  assert.equal((await status()).enabled,false)
  await manage('enable',id)
  await manage('install',null,read(`../packages/UMAD-${JSON.parse(read('../plugins/UMAD/manifest.json')).version}.whp`))
  assert.equal((await reload()).inferRoles,undefined)
  await manage('full',id)
  assert.equal(typeof (await reload()).inferRoles,'function')
  assert.deepEqual((await status()).solution.overrides,[])
  const p = {party:[],hits:[],end:2000,towers:[{end:1000,resolved:true,burst:true,x:100,y:92,count:0}]}
  assert.ok(full.review(p)[0].warn)
  assert.ok(!bare.review(p)[0].warn && bare.review(p)[0].actual.includes('0/2'))
  // Synthetic P3, first wave in round two. Interchanging markers changes the verdict only.
  await apply(encode({holes:{'2.1':[1,0,2]}}))
  const swapped = await reload()
  const party = [0,1,2].map(n=>({id:'p'+n,job:'D'+n,role:'D'+n,buffs:[],track:[]}))
  const fight = {start:0,end:60000,phases:[[0,3]],party,casts:[],deaths:[],hits:[],
    signs:party.map(({id},n)=>({id,n,start:0}))}
  full.event(fight,'00',[],0)
  fight.encounter.anchors = [0,30000].map(start=>({start,end:start+20000,heading:0}))
  fight.encounter.holes = [{start:0,id:'first',x:100,y:83,links:[],hits:[]},
    ...[[100,83],[117,100],[100,117]].map(([x,y],i)=>({
      start:30000,id:'h'+i,x,y,links:[[37000,party[i].id]],hits:[[37200,party[i].id]],
    }))]
  const tick = plugin => plugin.analyze(fight,party).events.find(e=>e.t===37200)
  assert.equal(tick(full).warn,false)
  assert.equal(tick(swapped).warn,true)
  assert.deepEqual(tick(swapped).lines.map(l=>l.mismatch),[true,true,false])
  assert.equal(tick(bare).lines,undefined)
  assert.equal(bare.analyze(fight,party).holes[1].links.length,1)

  let count = 0, changed = 0, rendered = false
  for (const file of process.argv.slice(2).filter(v=>v!=='--browser')) {
    modules[slot] = full
    const phase = Number(file.match(/-p([34])\.json$/)?.[1])
    const data = file.endsWith('.json') ? JSON.parse(fs.readFileSync(file)) : null
    const pulls = []
    if (data) pulls.push(phase ? null : reportFight(data))
    else {
      const src = new Source(file)
      src.read()
      pulls.push(...src.engine.history.filter(p => p.mod === id))
    }
    for (const pull of pulls) {
      function run(plugin) {
        modules[slot] = plugin
        const r = phase ? phaseReport(data,phase) : review(pull,true)
        assert.equal(r.mod,id)
        return clip(r,true)
      }
      const a = run(full), b = run(bare), c = run(patched)
      checkFacts(b)
      for (const key of ['phases','chapters','aoes','arenas','towers','casts','bossHealth'])
        assert.ok(isDeepStrictEqual(a[key],b[key]), 'mechanics changed '+key+' #'+count)
      assert.equal(a.holes.length,b.holes.length)
      assert.deepEqual(a.badges.filter(v=>v.timer).map(v=>v.label).sort(),b.badges.filter(v=>v.timer).map(v=>v.label).sort())
      const other = r => r.events.filter(e => e.title !== '黑洞 2 · 第2次')
      assert.ok(isDeepStrictEqual(other(a),other(c)), 'patch scope')
      for (const e of c.events.filter(e => e.title === '黑洞 2 · 第2次' && e.lines?.length)) {
        assert.deepEqual(e.lines.map(l=>l.marker),[1,5,2])
        assert.deepEqual(a.events.find(v=>v.t===e.t && v.lines).lines.map(l=>l.marker),[5,1,2])
        changed++
      }
      if (process.argv.includes('--browser') && !rendered && pull && b.phases.at(-1)[1] === 5) {
        const browser = new CdpBrowser()
        try {
          await browser.launch()
          for (const plugin of [full,bare]) {
            modules[slot] = plugin
            const r = review(pull,true)
            for (const entire of [false,true]) {
              const file = path.join(temp, count+'-'+(plugin===bare)+'-'+entire+'.html')
              fs.writeFileSync(file,html(r,entire))
              await browser.navigate(pathToFileURL(file).href)
              await browser.waitFor("typeof data !== 'undefined' && data && el('status').textContent.includes('–')",15000)
              assert.ok(await browser.evaluate(`(()=>{
                const t=data.chapters.map(c=>c.t)
                for (const at of [...t,...t.reverse(),data.from]) seek(at)
                el('play').click()
                return playing && cv.toDataURL().length>10000
              })()`))
              await browser.waitFor('now>data.from',5000)
              assert.ok(await browser.evaluate("el('play').click(); !playing"))
              if (plugin===bare) assert.ok(await browser.evaluate('!data.events.some(e=>e.warn||e.lines||e.plan||e.checks)'))
            }
          }
          rendered=true
        } finally { await browser.close() }
      }
      count++
    }
  }
  if (process.argv.includes('--browser')) assert.ok(rendered,'请附带到达 P5 的整场记录')
  if (process.argv.length>2) assert.ok(count)
  console.log('PASS solution settings, validation, full / mechanics / patch', {count,changed})
} finally {
  modules[slot] = full
  fs.rmSync(temp,{recursive:true,force:true})
}
