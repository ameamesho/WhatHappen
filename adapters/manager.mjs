import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { OneBot, endpoint, qqId } from './onebot.mjs'

function protect(value, decrypt = false) {
  if (!value) return ''
  const script = '$ErrorActionPreference="Stop";Add-Type -AssemblyName System.Security;' +
    '$b=[Convert]::FromBase64String([Console]::ReadLine());' +
    '[Console]::Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::' +
    (decrypt ? 'Unprotect' : 'Protect') + '($b,$null,"CurrentUser")))'
  const r = spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{
    input:(decrypt ? value : Buffer.from(value).toString('base64')) + '\n',
    windowsHide:true, timeout:8000, encoding:'utf8',
  })
  if (r.status !== 0 || !r.stdout.trim()) throw Error('Windows 凭据处理失败，请重新填写 Token')
  return decrypt ? Buffer.from(r.stdout.trim(),'base64').toString() : r.stdout.trim()
}
function read(file, fallback) {
  if (!fs.existsSync(file)) return fallback
  try { return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')) }
  catch { throw Error('本机配置文件无法读取，已停止修改') }
}
function write(file, value) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    fs.writeFileSync(tmp, JSON.stringify(value,null,2) + '\n',{mode:0o600,flag:'wx'})
    fs.renameSync(tmp,file)
  } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp) }
}

export function manager(root, Socket, getOutputDir) {
  const file = path.join(root,'onebot.local.json')
  const outputDirectory = getOutputDir || (() => path.join(root, 'renders'))
  const sessions = new Map(), logs = []
  const log = (id,room,message) => {
    logs.unshift({id,room,message,time:Date.now()})
    logs.length = Math.min(80,logs.length)
  }
  let accounts = [], problem = ''
  const permit = (a,room,user) => {
    // A second desktop may have revoked access while this instance was open.
    try {
      const fresh=read(file,{accounts:[]}).accounts.find(v=>v.id===a.id)
      if (!fresh?.enabled || JSON.stringify(fresh)!==JSON.stringify(a)) return false
    } catch { return false }
    if (room.startsWith('private:')) {
      const target=room.slice(8)
      return target===user && qqId(user) && a.privateUsers?.includes(user)
    }
    const g = a.groups.find(g => g.room===room)
    return !!g && (!user || !g.admins.length || g.admins.includes(user))
  }
  function restart(a) {
    sessions.get(a.id)?.close()
    sessions.delete(a.id)
    if (!a.enabled) return
    try {
      const bot = new OneBot(a,protect(a.secret,true),(r,u)=>permit(a,r,u),(r,m)=>log(a.id,r.replace(/^private:/,'私聊 '),m),Socket,outputDirectory)
      sessions.set(a.id,bot)
      bot.start()
    } catch { log(a.id,'','启动失败，请核对本机凭据并重新保存') }
  }
  try {
    const cfg = read(file,{accounts:[]})
    if (!Array.isArray(cfg.accounts) || cfg.accounts.some(a =>
      !qqId(a.qq) || typeof a.id!=='string' || !Array.isArray(a.groups) || endpoint(a.url)!==a.url ||
      (a.privateUsers!=null && (!Array.isArray(a.privateUsers)||!a.privateUsers.every(qqId))) ||
      a.groups.some(g=>!qqId(g.room) || !Array.isArray(g.admins) || !g.admins.every(qqId))))
      throw Error()
    accounts = cfg.accounts
    for (const a of accounts) restart(a)
  } catch { problem = 'onebot.local.json 格式异常，请修复后重启' }
  function snapshot() {
    return {warning:problem, logs:logs.slice(),
      accounts:accounts.map(a=>{
        const s=sessions.get(a.id)
        return {id:a.id, name:a.name, qq:a.qq, url:a.url, enabled:a.enabled, hasToken:!!a.secret,
          groups:a.groups.map(g=>({...g,admins:[...g.admins]})),
          privateUsers:(a.privateUsers||[]).map(room=>({room})),
          status:s?.status ?? (a.enabled?'启动失败':'已停用'), ready:!!s?.ready,
          watches:s?.bridge.watches() || []}
      }),
    }
  }
  async function request(q) {
    if (q.op==='status') return snapshot()
    if (problem) throw Error(problem)
    if (JSON.stringify(read(file,{accounts:[]}).accounts)!==JSON.stringify(accounts))
      throw Error('其他实例已更新配置，请重新启动本窗口')
    const a=accounts.find(v=>v.id===q.id)
    const s=sessions.get(q.id)
    const room=q.room
    if (q.op==='save') {
      if (q.id && !a) throw Error('账号已移除')
      if (!qqId(q.qq) || typeof q.name!=='string' || q.name.trim().length>30) throw Error('请检查 QQ 号和备注')
      const url=endpoint(q.url)
      if (accounts.some(v=>v!==a && (v.qq===q.qq || v.url===url))) throw Error('账号或地址已配置')
      if (a && q.qq!==a.qq) throw Error('更换 QQ 请新建连接，以免继承原群权限')
      if (typeof q.token!=='string' || q.token.length>1024) throw Error('请检查 Token')
      if (a?.secret && url!==a.url && !q.token && !q.clear) throw Error('修改地址时请重新填写 Token 或选择清除')
      const next={id:a?.id || randomUUID(),qq:q.qq,name:q.name.trim()||q.qq,url,
        secret:q.token?protect(q.token):q.clear?'':a?.secret||'',enabled:q.enabled===true,groups:a?.groups||[],privateUsers:a?.privateUsers||[]}
      const list=a?accounts.map(v=>v===a?next:v):[...accounts,next]
      write(file,{accounts:list})
      accounts=list
      restart(next)
      return {...snapshot(),selected:next.id}
    }
    if (q.op==='private' || q.op==='removePrivate') {
      if(!a || !qqId(room) || room===a.qq) throw Error('请检查好友 QQ 号，不能添加机器人自己')
      const add=q.op==='private'
      const privateUsers=(a.privateUsers||[]).filter(id=>id!==room)
      if(add){
        if(accounts.some(v=>v!==a && v.privateUsers?.includes(room))) throw Error('该私聊已由其他连接管理')
        privateUsers.push(room)
      }
      write(file,{accounts:accounts.map(v=>v===a?{...a,privateUsers}:v)})
      a.privateUsers=privateUsers
      s?.bridge.stop('private:'+room)
      log(a.id,'私聊 '+room,add?'已添加私聊授权':'已撤销私聊授权')
      return snapshot()
    }
    if (q.op==='group' || q.op==='removeGroup') {
      if (!qqId(room)) throw Error('请检查群号')
      const add=q.op==='group'
      if (!a) throw Error('请先保存账号')
      const groups=a.groups.filter(g=>g.room!==room)
      if (add) {
        if (accounts.some(v=>v!==a && v.groups.some(g=>g.room===room)))
          throw Error('该群已由其他连接管理，请勿重复绑定')
        if (!Array.isArray(q.admins) || !q.admins.every(qqId)) throw Error('请检查管理员 QQ 号')
        groups.push({room,admins:[...new Set(q.admins)]})
      }
      write(file,{accounts:accounts.map(v=>v===a?{...a,groups}:v)})
      a.groups=groups
      s?.bridge.stop(room)
      log(q.id,room,add?'群授权已保存':'已移除群授权')
    } else if (!a) throw Error('未找到连接')
    else if (q.op==='delete') {
      const list=accounts.filter(v=>v!==a)
      write(file,{accounts:list})
      accounts=list
      s?.close()
      sessions.delete(a.id)
    } else if (q.op==='enable') {
      const next={...a,enabled:q.enabled===true}
      const list=accounts.map(v=>v===a?next:v)
      write(file,{accounts:list})
      accounts=list
      restart(next)
    } else if (q.op==='stop' && qqId(room)) {
      const dm=q.kind==='private'
      s?.bridge.stop(dm?'private:'+room:room)
      log(a.id,dm?'私聊 '+room:room,'已从本机停止该会话任务')
    } else if (!s?.ready) throw Error('请先连接 OneBot')
    else if (q.op==='list' || q.op==='friends') {
      const dm=q.op==='friends'
      const list=await s.call(dm?'get_friend_list':'get_group_list')
      if (!Array.isArray(list)) throw Error('未取得列表，请手动输入号码')
      return {...snapshot(),choices:list.map(g=>({room:String(dm?g.user_id:g.group_id),
        name:String((dm?g.remark||g.nickname:g.group_name)||'')})).filter(g=>qqId(g.room))}
    } else if (q.op==='test' && qqId(room) && q.confirm===room) {
      await s.verify()
      const dm=q.kind==='private'
      if (sessions.get(a.id)!==s || !permit(a,dm?'private:'+room:room,dm?room:undefined)) throw Error('该会话未授权')
      await s.call(dm?'send_private_msg':'send_group_msg',{...(dm?{user_id:+room}:{group_id:+room}),
        message:[{type:'text',data:{text:'WhatHappen · 机器人连接测试成功。'}}]})
      log(a.id,dm?'私聊 '+room:room,'已发送测试文本')
    } else throw Error('不支持的操作')
    return snapshot()
  }
  function summary() {
    let connected = 0, failed = 0
    for (const a of accounts) {
      if (!a.enabled) continue
      const s = sessions.get(a.id)
      if (s?.ready) connected++
      else if (!s || s.failed) failed++
    }
    return { connected, failed }
  }
  return {request, summary, close:()=>{for(const s of sessions.values()) s.close()}}
}
