// Runs from the verified staging directory so Windows can release both executables.
import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'

const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
export function managed(name) {
  return /^(?:[\w-]+\.(?:mjs|js)|WhatHappen\.exe|index\.html|Start\.cmd|(?:README|CONNECTORS)\.md|(?:trusted-packages|fflogs\.example|connectors\.example)\.json|runtime\/(?:node\.exe|LICENSE\.txt)|adapters\/[\w-]+\.mjs|(?:assets|maps)\/[\w-]+\.(?:svg|ico|png|webp))$/.test(name)
}
async function retry(fn) {
  for(let i=0;;i++) {
    try{return fn()}catch(e){if(i>=50||!['EPERM','EACCES','EBUSY'].includes(e.code)) throw e}
    await delay(200)
  }
}
export async function replace(root,stage,files,health) {
  const undo=[]
  try {
    // The running launcher must exit before any other file is changed.
    for(const [name,sum] of Object.entries(files).sort(([a],[b])=>Number(b==='WhatHappen.exe')-Number(a==='WhatHappen.exe'))) {
      if(!managed(name)) throw Error('非程序文件')
      const dst=path.join(root,name), src=path.join(stage,'next',name), old=path.join(stage,'previous',name)
      for(const file of [path.dirname(dst),dst]) {
        if(fs.lstatSync(file,{throwIfNoEntry:false})?.isSymbolicLink()) throw Error('目录存在链接')
      }
      if(hash(src)!==sum) throw Error('暂存文件校验失败')
      const exists=fs.existsSync(dst)
      if(exists && hash(dst)===sum) continue
      fs.mkdirSync(path.dirname(dst),{recursive:true})
      if(exists) {
        fs.mkdirSync(path.dirname(old),{recursive:true})
        await retry(()=>fs.renameSync(dst,old))
      }
      undo.push(async()=>{
        await retry(()=>fs.rmSync(dst,{force:true}))
        if(exists) await retry(()=>fs.renameSync(old,dst))
      })
      fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL)
      if(hash(dst)!==sum) throw Error('写入校验失败')
    }
    await health()
  }catch(e){
    const errors=[]
    for(const restore of undo.reverse()) try{await restore()}catch(err){errors.push(err)}
    if(errors.length) throw new AggregateError(errors,'恢复失败，请保留 previous 目录')
    throw e
  }
}
async function run() {
  const stage=path.dirname(import.meta.dirname),root=path.dirname(stage)
  if(!/^\.wh-update-[a-f0-9-]{36}$/.test(path.basename(stage))) throw Error('暂存路径无效')
  const {files,pid,version}=JSON.parse(fs.readFileSync(path.join(stage,'plan.json')))
  const launch=async(check=false)=>{
    const env={...process.env}
    if(check) env.WH_UPDATE_CHECK=path.basename(stage)
    const child=spawn(path.join(root,'WhatHappen.exe'),[],{cwd:root,stdio:'ignore',detached:true,env})
    await once(child,'spawn')
    child.unref()
    if(!check) return
    for(let i=0;i<240;i++){
      if(fs.existsSync(path.join(stage,'ready'))) return
      if(child.exitCode!==null) break
      await delay(250)
    }
    if(child.exitCode===null) child.kill()
    throw Error('新版启动未完成')
  }
  for(let i=0;i<240;i++){
    try{process.kill(pid,0)}catch{break}
    if(i===239) throw Error('原进程未退出')
    await delay(250)
  }
  await delay(1200)
  try{
    await replace(root,stage,files,()=>launch(true))
  }catch(e){
    fs.writeFileSync(path.join(stage,'failure.txt'),String(e))
    if(!(e instanceof AggregateError)) {
      fs.writeFileSync(path.join(root,'.wh-update-error'),'更新 '+version+' 失败，已恢复原版本。')
      await launch()
    }
    return
  }
  // A separate process removes the staging runtime after this worker exits.
  const cleanup=spawn(path.join(root,'runtime/node.exe'),['-e',
    "setTimeout(()=>require('node:fs').rmSync(process.argv[1],{recursive:true,force:true,maxRetries:8,retryDelay:300}),1200)",stage],
    {cwd:root,detached:true,stdio:'ignore',windowsHide:true})
  cleanup.unref()
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await run()

