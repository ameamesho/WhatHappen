// Read-only comparison against the sibling stable checkout. Never print raw rows.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'wh-compare-'))
process.env.RAIDSCOPE_STATE = process.env.RAIDSCOPE_CONNECTOR_DIR = tmp
process.env.RAIDSCOPE_GAME = tmp
const digest = x => createHash('sha256').update(JSON.stringify(x, (key,v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)) : v) ?? '').digest('hex')
async function sample(root,file) {
  const {review} = await import(root+'core.mjs')
  const {clip} = await import(root+'replay.mjs')
  const {assets} = await import(root+'resources.mjs')
  const {Source} = await import(root+'source.mjs')
  let pulls
  if (file.endsWith('.log')) {
    const source = new Source(file)
    source.read()
    pulls = source.engine.history
  } else {
    const ff = await import(root+'adapters/'+(root==='../'?'fflogs-fight':'fflogs-p3')+'.mjs')
    const d = JSON.parse(fs.readFileSync(file,'utf8'))
    const phase = Number(file.match(/-p([34])\.json$/)?.[1])
    pulls = [phase ? (ff.phaseReport ? ff.phaseReport(d,phase) : ff['p'+phase+'Review'](d)) : ff.reportFight(d)]
  }
  return pulls.map(p=>{
    const r = p.summary ? p : review(p,true)
    const fields = {text:r.text,summary:r.summary,mod:p.mod}
    for (const full of [false,true]) {
      const c = clip(r,full)
      delete c.display
      for (const [k,v] of Object.entries({...c,...assets(c)})) fields[(full?'full.':'clip.')+k]=digest(v)
    }
    return {fields,phase:p.phases.at(-1)[1],mod:p.mod,outcome:p.outcome}
  })
}
try {
  for (const file of process.argv.slice(2)) {
    const a = await sample('../../WhatHappen/',file)
    global.gc?.()
    const b = await sample('../',file)
    const diffs=[]
    for(let i=0;i<Math.max(a.length,b.length);i++) {
      const keys = new Set([...Object.keys(a[i]?.fields??{}),...Object.keys(b[i]?.fields??{})])
      const changed = [...keys].filter(k=>a[i]?.fields[k]!==b[i]?.fields[k])
      if(changed.length) diffs.push([i+1,changed])
    }
    console.log({source:path.extname(file),old:a.length,current:b.length,umad:b.filter(p=>p.mod==='umad').length,clear:b.filter(p=>p.outcome==='完成').length,phases:Object.keys(Object.groupBy(b,p=>p.phase)),mismatches:diffs.length},JSON.stringify(diffs.slice(0,2)))
    if(!a.length || diffs.length) process.exitCode=1
  }
} finally { fs.rmSync(tmp,{recursive:true,force:true}) }
