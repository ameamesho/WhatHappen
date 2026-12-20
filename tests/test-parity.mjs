// Compare with the published UMAD build in a disposable directory. Never print raw rows.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'wh-compare-'))
process.env.RAIDSCOPE_STATE = process.env.RAIDSCOPE_CONNECTOR_DIR = tmp
process.env.RAIDSCOPE_GAME = tmp
function baselineRoot() {
  if (process.env.WH_PARITY_ROOT) return path.resolve(process.env.WH_PARITY_ROOT)
  const archive = path.resolve(import.meta.dirname,
    '../../WhatHappen-Releases/2.0.0/WhatHappen-2.0.0-UMAD-win-x64.zip')
  // Verify the published archive before loading any code from it.
  const hash = createHash('sha256').update(fs.readFileSync(archive)).digest('hex')
  if (hash !== '14923e7d7f9b6269e5b67b980c85f9637ea46f9227c97ece955de31f422c0bd3')
    throw Error('2.0.0 UMAD 发行包校验失败，请核对基线文件')
  const dest = path.join(tmp,'baseline')
  execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
    '[IO.Compression.ZipFile]::ExtractToDirectory($env:WH_ARCHIVE,$env:WH_DEST)'],
    {windowsHide:true,env:{...process.env,WH_ARCHIVE:archive,WH_DEST:dest}})
  return path.join(dest,'WhatHappen')
}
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
    const adapter = new URL('adapters/fflogs-fight.mjs',new URL(root,import.meta.url))
    const ff = await import(fs.existsSync(adapter) ? adapter.href : root+'adapters/fflogs-p3.mjs')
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
  const baseline = pathToFileURL(baselineRoot() + path.sep).href
  for (const file of process.argv.slice(2)) {
    const a = await sample(baseline,file)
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
