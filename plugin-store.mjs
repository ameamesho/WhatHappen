import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { unpack, sha } from './whp.mjs'
import { verifiedFiles } from './plugin-signature.mjs'
import { configPlugin, validateManifest } from './config-plugin.mjs'

const home = import.meta.dirname
const state = path.resolve(process.env.RAIDSCOPE_STATE || path.join(home,'state'),'plugins')
const file = path.join(state,'registry.json')
const bundled = path.join(home,'plugins','UMAD')
const read = f=>JSON.parse(fs.readFileSync(f,'utf8'))
const trusted = read(path.join(home,'trusted-packages.json'))
const builtins = new Map()
const failures = []
function decode(bytes, existing=false) {
  const files=unpack(bytes)
  const json = name => {
    const data=files.get(name)
    if (!data || data.length>65536) throw Error('插件包缺少必要文件或文件过大，无法安装')
    return JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(data))
  }
  const manifest=validateManifest(json('manifest.json'))
  if (manifest.type==='config') {
    if (manifest.id==='umad' || files.size!==2) throw Error('插件包结构不符合规范，无法安装')
    return configPlugin(manifest,json('rules.json'))
  }
  const hash=sha(bytes)
  if (manifest.type!=='script') throw Error('插件类型无效')
  // Allow the published 1.0.0 and preserve pre-signing development installs on upgrade.
  const legacy=trusted[hash]===manifest.id && (existing || manifest.version==='1.0.0')
  return {id:manifest.id,manifest,hash,files:legacy ? files : verifiedFiles(bytes,files)}
}
async function script(root,manifest) {
  const {default:plugin}=await import(pathToFileURL(path.join(root,'index.mjs')).href)
  if (plugin.id!==manifest.id || !plugin.match || !plugin.review) throw Error('插件文件不完整，无法加载')
  fs.accessSync(path.join(root,'maps',manifest.id+'.svg'))
  const view=fs.readFileSync(path.join(root,'view.js'),'utf8')
  new Function(view)
  return {...plugin,manifest,root,view,presets:read(path.join(root,'waymarks.json'))}
}
function supportsSolution({manifest}) {
  return manifest.type === 'script' && manifest.solutionApi === 1
}
function configured(plugin, settings) {
  if (!supportsSolution(plugin)) return plugin
  try {
    return {...plugin,...plugin.configureSolution(settings)}
  } catch {
    failures.push('插件「'+plugin.id+'」解法配置不兼容，本次只显示机制')
    return {...plugin,...plugin.configureSolution({enabled:false})}
  }
}
function parsePatch(bytes) {
  if (!bytes?.length || bytes.length > 16384) throw Error('解法补丁必须为不超过 16 KB 的 JSON')
  try {
    const patch = JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes))
    if (!patch) throw Error()
    return patch
  } catch { throw Error('解法补丁不是有效的 JSON') }
}
async function activate(pkg) {
  if (!pkg.hash) return pkg
  // Only byte-for-byte approved ZIPs reach disk as executable modules.
  const dir=path.join(state,pkg.hash)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(state,{recursive:true})
    const stage=fs.mkdtempSync(path.join(state,'stage-'))
    try {
      for (const [key,data] of pkg.files) {
        const target=path.join(stage,key)
        fs.mkdirSync(path.dirname(target),{recursive:true})
        fs.writeFileSync(target,data,{flag:'wx'})
      }
      fs.renameSync(stage,dir)
    } finally {fs.rmSync(stage,{recursive:true,force:true})}
  }
  for (const [key,data] of pkg.files)
    if (!fs.readFileSync(path.join(dir,key)).equals(data)) throw Error('插件文件校验未通过，请尝试重新安装')
  return script(dir,pkg.manifest)
}
function registry() {
  return fs.existsSync(file)?read(file):{packages:{},disabled:[],removed:[],order:[]}
}
function validateId(id) {
  if (typeof id!=='string'||!/^[a-z][a-z0-9_-]{1,31}$/.test(id)) throw Error('插件信息无效')
}
function installed(db) {
  const items=new Map(builtins)
  for (const id of db.removed) items.delete(id)
  for (const [id,encoded] of Object.entries(db.packages)) {
    const pkg=decode(Buffer.from(encoded,'base64'),true)
    if (pkg.id!==id) throw Error('插件信息不一致，请尝试重新安装')
    items.set(id,pkg)
  }
  return items
}
const initial = fs.existsSync(file)?sha(fs.readFileSync(file)):''
export async function activePlugins() {
  const list=[]
  if (process.env.WH_BASE_ONLY==='1') return list
  if (fs.existsSync(bundled)) {
    try {
      const m=validateManifest(read(path.join(bundled,'manifest.json')))
      if (m.id!=='umad') throw Error()
      builtins.set(m.id,await script(bundled,m))
    } catch { failures.push('内置副本插件（绝妖星）加载失败') }
  }
  try {
    const db=registry()
    const items=new Map(builtins)
    for (const id of db.removed) items.delete(id)
    for (const [id,data] of Object.entries(db.packages)) {
      try {
        const pkg=decode(Buffer.from(data,'base64'),true)
        if (pkg.id!==id) throw Error()
        items.set(id,pkg)
      } catch {failures.push('插件「'+id+'」校验失败，已跳过加载')}
    }
    for (const id of new Set([...db.order,...items.keys()])) {
      if (!items.has(id)||db.disabled.includes(id)) continue
      try {
        const plugin = await activate(items.get(id))
        list.push(configured(plugin, db.solutions?.[id]))
      }
      catch { failures.push('插件「'+id+'」加载失败') }
    }
  } catch { failures.push('插件列表读取失败，请检查程序目录权限') }
  for (const message of failures) console.error(message)
  return list
}
function status(db) {
  const items=installed(db)
  const plugins=[]
  for (const id of new Set([...db.order,...items.keys()])) {
    if (!items.has(id)) continue
    const {manifest}=items.get(id)
    const settings = db.solutions?.[id]
    const solution = supportsSolution(items.get(id)) ? {
      enabled: settings?.enabled !== false, overrides: Object.keys(settings?.patch?.rules ?? {})
    } : undefined
    plugins.push({manifest,solution,enabled:!db.disabled.includes(id),builtin:builtins.has(id)&&!db.packages[id]})
  }
  return {plugins, failures, pending:initial!==(fs.existsSync(file)?sha(fs.readFileSync(file)):'')}
}
export async function manage(op,id,bytes) {
  if (op==='list') return status(registry())
  if (op==='inspect') return decode(bytes).manifest
  fs.mkdirSync(state,{recursive:true})
  const lock=path.join(state,'writing.lock')
  const fd=fs.openSync(lock,'wx')
  const tmp=file+'.'+randomUUID()
  try {
    const db=registry()
    const items=installed(db)
    if (op==='install') {
      const pkg=decode(bytes)
      id=pkg.id
      const plugin = await activate(pkg)
      const settings = db.solutions?.[id]
      if (settings && !supportsSolution(plugin) && (!settings.enabled || settings.patch))
        throw Error('该版本不支持解法配置，请先恢复默认解法')
      if (settings?.patch) plugin.configureSolution({patch:settings.patch})
      db.packages[id]=bytes.toString('base64')
      db.removed=db.removed.filter(v=>v!==id)
      if (!items.has(id)) db.disabled=db.disabled.filter(v=>v!==id)
    } else {
      validateId(id)
      if (!items.has(id)) throw Error('未找到该插件')
      if (['mechanics','full','patch','resetPatch'].includes(op)) {
        const plugin = await activate(items.get(id))
        if (!supportsSolution(plugin)) throw Error('该插件不支持解法配置')
        const solutions = db.solutions ??= {}
        const settings = solutions[id] ??= {enabled:true}
        if (op === 'patch') {
          const patch = parsePatch(bytes)
          plugin.configureSolution({patch})
          settings.patch = patch
        } else if (op === 'resetPatch') delete settings.patch
        else settings.enabled = op === 'full'
      } else {
        if (op==='remove') {
          delete db.solutions?.[id]
          delete db.packages[id]
          if (builtins.has(id)) db.removed.push(id)
          db.order=db.order.filter(v=>v!==id)
        } else if (op==='prefer') db.order=[id,...db.order.filter(v=>v!==id)]
        else if (!['enable','disable'].includes(op)) throw Error('不支持的操作')
        db.disabled=db.disabled.filter(v=>v!==id)
        if (op==='disable') db.disabled.push(id)
      }
    }
    const data=JSON.stringify(db)
    if (data.length>32*1024*1024 || Object.keys(db.packages).length>64) throw Error('已安装的插件数量过多或占用空间过大，请先卸载部分插件')
    fs.writeFileSync(tmp,data,{flag:'wx',flush:true})
    fs.renameSync(tmp,file)
    return status(db)
  } finally {
    fs.rmSync(tmp,{force:true})
    fs.closeSync(fd)
    fs.unlinkSync(lock)
  }
}
