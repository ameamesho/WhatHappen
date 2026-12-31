import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID,verify} from 'node:crypto'
import {publisher} from './plugin-signature.mjs'
import {manage} from './plugin-store.mjs'
import {unpack,sha,maxPackage} from './whp.mjs'
import {managed} from './update-worker.mjs'

export const version='2.2.0'
const root=import.meta.dirname
const repo='ameamesho/WhatHappen'
const state=path.resolve(process.env.RAIDSCOPE_STATE||path.join(root,'state'))
const prefs=path.join(state,'updates.json')
export const signingData=data=>Buffer.from('WhatHappen/Updates/v1\0'+JSON.stringify(data))
export function compare(a,b) {
  const x=a.split('.'),y=b.split('.')
  for(let i=0;i<3;i++) if(+x[i]!==+y[i]) return +x[i]-y[i]
  return 0
}
export function readCatalog(bytes) {
  const {data,signature}=JSON.parse(bytes)
  if(!verify('sha256',signingData(data),{key:publisher,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64')))
    throw Error('更新目录签名无效，已停止更新')
  const semver=/^\d{1,6}\.\d{1,6}\.\d{1,6}$/
  if(data.schema!==1||!Array.isArray(data.items)) throw Error('不支持此更新目录')
  for(const a of data.items) {
    if(!/^[a-z][a-z0-9_-]{0,47}$/.test(a.id)||!semver.test(a.version)||!semver.test(a.minCore)||
      !/^[a-f0-9]{64}$/.test(a.sha256)||!['stable','preview'].includes(a.channel)||
      !/^[\w-][\w.-]*$/.test(a.tag)||! (/^[\w-][\w.-]*$/.test(a.file)&&a.file.endsWith(a.id==='core'?'.zip':'.whp')))
      throw Error('更新目录格式错误')
  }
  return data.items
}
export function choices(items,installed,channel,current=version) {
  const best=new Map()
  for(const item of items) {
    if(item.channel!=='stable' && channel!=='preview') continue
    const old=best.get(item.id)
    if(!old||compare(item.version,old.version)>0) best.set(item.id,item)
  }
  return [...best.values()].map(a=>{
    const local=a.id==='core'?current:installed.find(p=>p.manifest.id===a.id)?.manifest.version
    return {...a,local,blocked:compare(a.minCore,current)>0,action:!local?'new':compare(a.version,local)>0?'upgrade':'current'}
  })
}
async function download(url,limit,timeout) {
  const r=await fetch(url,{signal:AbortSignal.timeout(timeout),headers:{'User-Agent':'WhatHappen/'+version}})
  if(!r.ok||Number(r.headers.get('content-length'))>limit) throw Error('无法获取更新文件，请检查 GitHub 连接')
  let size=0
  const chunks=[]
  for await(const chunk of r.body) {
    if((size+=chunk.length)>limit) throw Error('更新文件过大')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
export async function fetchCatalog() {
  const stamp=Date.now()
  for(const url of ['https://raw.githubusercontent.com/'+repo+'/main/updates.json?t='+stamp,
    'https://api.github.com/repos/'+repo+'/contents/updates.json?ref=main']) {
    try{
      const raw=await download(url,512*1024,12000)
      return readCatalog(url.includes('api.github.com')?Buffer.from(JSON.parse(raw).content,'base64'):raw)
    }catch(e){if(url.includes('api.github.com')) throw e}
  }
}
export async function asset(a) {
  const bytes=await download('https://github.com/'+repo+'/releases/download/'+a.tag+'/'+a.file,
    a.id==='core'?128*1024*1024:maxPackage,180000)
  if(sha(bytes)!==a.sha256) throw Error('更新包校验失败，已取消安装')
  return bytes
}
export function stageCore(bytes,a,base=root) {
  if(sha(bytes)!==a.sha256) throw Error('本体校验失败')
  const files={},bundle=unpack(bytes,true)
  for(const key of bundle.keys()) {
    const name=key.slice('WhatHappen/'.length)
    if(!key.startsWith('WhatHappen/')||!managed(name)) throw Error('更新包包含非本体文件')
    files[name]=sha(bundle.get(key))
  }
  for(const key of ['app.mjs','WhatHappen.exe','index.html','runtime/node.exe','update-worker.mjs','updates.mjs'])
    if(!files[key]) throw Error('更新包不完整')
  const stage=path.join(base,'.wh-update-'+randomUUID())
  fs.mkdirSync(stage)
  try {
    for(const [key,value] of bundle){
      const dest=path.join(stage,'next',key.slice('WhatHappen/'.length))
      fs.mkdirSync(path.dirname(dest),{recursive:true})
      fs.writeFileSync(dest,value,{flag:'wx'})
    }
    fs.writeFileSync(path.join(stage,'plan.json'),JSON.stringify({files,pid:process.pid,version:a.version}))
    return stage
  }catch(e){fs.rmSync(stage,{recursive:true,force:true});throw e}
}
export function updates(inCombat,shutdown) {
  let config={auto:true,channel:'stable'},items,checked,error,busy=false,pending=false
  try{
    const saved=JSON.parse(fs.readFileSync(prefs))
    config={auto:saved.auto!==false,channel:saved.channel==='preview'?'preview':'stable'}
  }catch{}
  const message=path.join(root,'.wh-update-error')
  const rollback=fs.existsSync(message)?fs.readFileSync(message,'utf8'):''
  const list=async()=>choices(items??[],(await manage('list')).plugins,config.channel)
  const portable=fs.existsSync(path.join(root,'WhatHappen.exe')) && !fs.existsSync(path.join(root,'.git')) &&
    !fs.existsSync(path.join(root,'.wh-program.json'))
  const check=async()=>{
    error=''
    try{items=await fetchCatalog();checked=Date.now()}
    catch(e){error=/^[一-龥]/.test(e.message)?e.message:'检查失败，请检查 GitHub 连接后重试'}
  }
  const request=async(op,id,target)=>{
    if(op==='status') return {version,...config,checked,error,rollback,busy,pending,portable,items:await list()}
    if(busy||pending) throw Error('正在处理更新，请稍候')
    busy=true
    try{
      if(op==='check') await check()
      else if(['stable','preview','auto','manual'].includes(op)){
        if(['auto','manual'].includes(op)) config.auto=op==='auto'
        else config.channel=op
        fs.mkdirSync(state,{recursive:true})
        fs.writeFileSync(prefs,JSON.stringify(config))
      }else if(op==='install'){
        if(inCombat()) throw Error('战斗中暂不安装，请在战斗结束后重试')
        const a=(await list()).find(v=>v.id===id && v.version===target)
        if(!a||a.blocked||a.action==='current') throw Error('请重新检查版本或先升级本体')
        if(id==='core'&&!portable) throw Error('开发或同步目录请通过开发工具更新')
        const bytes=await asset(a)
        if(inCombat()) throw Error('已进入战斗，安装已取消')
        if(id==='core'){
          const stage=stageCore(bytes,a)
          const env={...process.env}
          delete env.NODE_OPTIONS
          delete env.NODE_PATH
          const child=spawn(path.join(stage,'next/runtime/node.exe'),[path.join(stage,'next/update-worker.mjs')],
            {env,detached:true,stdio:'ignore',windowsHide:true,cwd:stage})
          await once(child,'spawn')
          child.unref()
          pending=true
          setTimeout(shutdown,800)
        }else{
          const m=await manage('inspect',id,bytes)
          if(m.id!==id||m.version!==a.version) throw Error('插件与目录不符')
          await manage('install',id,bytes)
        }
      }else throw Error('未知更新操作')
    }finally{busy=false}
    return request('status')
  }
  if(config.auto && (!process.env.RAIDSCOPE_STATE||process.env.WH_CHECK_UPDATES==='1')) void request('check').catch(()=>{})
  return request
}

