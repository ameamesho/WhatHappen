// No QQ login or external network. Optionally provide a local ws package for a loopback integration run.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { manager } from '../adapters/manager.mjs'
import { endpoint } from '../adapters/onebot.mjs'

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wh-qq-'))
const local=path.join(dir,'Network_1.log')
const row=(k,t,s)=>k+'|2026-01-01T00:00:0'+t+'.0000000+09:00|'+s+'|hash\n'
fs.writeFileSync(local,row('01',1,'553|妖星乱舞绝境战')+
  row('11',2,'1|10000001')+
  row('03',2,'10000001|测试|15|64|0|0||0|0|300|400|500|10000|||99|101|0|0')+
  row('260',3,'1|0|1|0')+row('33',8,'1|8000000D|00')+row('260',8,'0|0|1|0'))
process.env.RAIDSCOPE_LOGS=local
process.env.RAIDSCOPE_STATE=dir
const sent=[]
let rejectImage=false
let role='admin',login='880001',push,server,ws,token
function handle(raw,send){
  const {echo,action,params}=JSON.parse(raw)
  if(rejectImage && action==='send_group_msg' && params.message[0].type==='image'){
    rejectImage=false
    return send(JSON.stringify({retcode:100,echo}))
  }
  let data=null
  if(action==='get_login_info') data={user_id:+login}
  else if(action==='get_group_list')data=[{group_id:770002,group_name:'离线测试'}]
  else if(action==='get_group_member_info')data={...params,role}
  else if(action==='get_friend_list')data=[{user_id:770002,nickname:'测试好友'}]
  else if(action==='send_group_msg'||action==='upload_group_file')sent.push(params)
  else if(action==='send_private_msg'||action==='upload_private_file')sent.push({...params,action})
  else assert.fail(action)
  send(JSON.stringify({retcode:0,echo,data}))
}
class Fake {
  constructor(url){
    token=new URL(url).searchParams.get('access_token')
    this.readyState=1
    push=m=>this.onmessage({data:JSON.stringify(m)})
    setImmediate(()=>this.onopen())
  }
  send(raw){handle(raw,data=>this.onmessage({data}))}
  close(){this.readyState=3;this.onclose()}
}
let port=7345,Socket=Fake
if(process.argv[2]){
  const {WebSocketServer}=createRequire(import.meta.url)(process.argv[2])
  server=new WebSocketServer({host:'127.0.0.1',port:0})
  await new Promise(resolve=>server.once('listening',resolve))
  port=server.address().port
  Socket=undefined
  server.on('connection',(socket,req)=>{
    ws=socket
    token=new URL(req.url,'http://127.0.0.1').searchParams.get('access_token')
    push=m=>socket.send(JSON.stringify(m))
    socket.on('message',raw=>handle(raw,data=>socket.send(data)))
  })
}
const wait=async(fn,ms=8000)=>{
  const end=Date.now()+ms
  while(!await fn()){if(Date.now()>end)throw Error('timeout '+String(fn));await sleep(40)}
}
const msg=(id,text='/复盘 状态',extra={})=>push({post_type:'message',message_type:'group',self_id:880001,
  group_id:770002,user_id:990001,message_id:id,message:[{type:'text',data:{text}}],...extra})
let m=manager(dir,Socket)
const status=()=>m.request({op:'status'})
try{
  assert.throws(()=>endpoint('ws://example.com:4000/'))
  assert.throws(()=>endpoint('ws://localhost:4000/?access_token=secret'))
  const auth='test+only/#ABC'
  const saved=await m.request({op:'save',name:'测试',qq:login,token:auth,url:'ws://127.0.0.1:'+port,enabled:true})
  const id=saved.selected,room='770002'
  assert.ok(!JSON.stringify(saved).includes(auth))
  assert.ok(!fs.readFileSync(path.join(dir,'onebot.local.json'),'utf8').includes(auth))
  const ready=async()=> (await status()).accounts[0].ready
  await wait(ready)
  assert.equal(token,auth)
  assert.equal((await m.request({op:'list',id})).choices[0].room,room)
  msg(1)
  await wait(async()=> (await status()).logs.some(v=>v.message.includes('未授权')))
  await m.request({op:'group',id,room,admins:['990001']})
  msg(2,undefined,{user_id:990002})
  role='member'
  msg(3)
  await wait(async()=> (await status()).logs.some(v=>v.message.includes('身份')))
  assert.equal(sent.length,0)
  role='owner'
  msg(4);msg(4)
  await wait(()=>sent.length===1)
  assert.match(sent[0].message[0].data.text,/没有正在监听/)
  msg(5,'/复盘 回放 本地')
  await wait(()=>sent.length>=4,25000)
  assert.equal(sent.length,4)
  assert.ok(sent.every(v=>String(v.group_id)===room))
  assert.ok(sent.some(v=>v.message?.[0].type==='image'&&v.message[0].data.file.startsWith('base64://')))
  assert.ok(sent.some(v=>v.file?.endsWith('.html') && fs.existsSync(v.file)))
  msg(6,'/复盘 监听 本地')
  await wait(()=>sent.some(v=>v.message?.[0].data.text?.includes('已开始监听')))
  // Same number for a group and a friend must never share a session.
  const dm=(n,text,extra={})=>msg(n,text,{message_type:'private',sub_type:'friend',group_id:undefined,user_id:+room,...extra})
  const start=sent.length
  dm(101,'/复盘 状态')
  await wait(async()=> (await status()).logs.some(v=>v.message.includes('私聊未授权')))
  assert.equal((await m.request({op:'friends',id})).choices[0].room,room)
  await m.request({op:'private',id,room})
  dm(102,'/复盘 状态',{sub_type:'group'})
  dm(103,'/复盘 状态',{sender:{user_id:990001}})
  dm(4,'/复盘 状态')
  await wait(()=>sent.length===start+1)
  assert.match(sent.at(-1).message[0].data.text,/没有正在监听/)
  dm(5,'/复盘 回放 本地')
  await wait(()=>sent.length>=start+4,25000)
  const result=sent.slice(start)
  assert.equal(result.length,4)
  assert.ok(result.every(v=>String(v.user_id)===room&&v.group_id===undefined))
  assert.ok(result.some(v=>v.action==='upload_private_file'&&fs.existsSync(v.file)))
  assert.ok(result.some(v=>v.action==='send_private_msg'&&v.message[0].type==='image'))
  dm(6,'/复盘 监听 本地')
  await wait(()=>sent.length===start+5)
  assert.equal((await status()).accounts[0].watches.length,2)
  await m.request({op:'removePrivate',id,room})
  assert.deepEqual((await status()).accounts[0].watches.map(v=>v.room),[room])
  await assert.rejects(m.request({op:'test',kind:'private',id,room,confirm:room}))
  // Simulate consecutive wipes. A fresh detail process must identify the latest fight.
  const sample=fs.readFileSync(local,'utf8')
  const wipe=minute=>fs.appendFileSync(local,sample.replaceAll('T00:00:', 'T00:0'+minute+':').replaceAll(':08.',':48.'))
  const kinds=from=>sent.slice(from).map(v=>v.file?'file':v.message[0].type).sort()
  const pngCount=()=>fs.readdirSync(path.join(dir,'renders')).filter(f=>f.endsWith('.png')).length
  let mark=sent.length
  wipe(1)
  await wait(()=>sent.length>=mark+2,20000)
  assert.deepEqual(kinds(mark),['image','text'])
  const count=pngCount()
  msg(20,'/复盘 回放')
  await wait(()=>sent.length>=mark+3)
  await sleep(400)
  assert.deepEqual(kinds(mark),['file','image','text'])
  assert.equal(pngCount(),count)
  msg(21,'/复盘 回放')
  await wait(()=>sent.length>=mark+4)
  assert.match(sent.at(-1).message[0].data.text,/刚刚发过/)
  await sleep(350)
  mark=sent.length
  rejectImage=true
  wipe(2)
  await wait(async()=>!rejectImage && (await status()).logs.some(v=>v.message.includes('发送失败')))
  assert.deepEqual(kinds(mark),['text'])
  msg(22,'/复盘 回放')
  await wait(()=>sent.length>=mark+3,20000)
  assert.deepEqual(kinds(mark),['file','image','text'])
  await sleep(400)
  mark=sent.length
  wipe(3)
  await wait(()=>sent.length>=mark+2)
  msg(23,'/复盘 回放 本地')
  await wait(()=>sent.length>=mark+5,20000)
  assert.deepEqual(kinds(mark),['file','image','image','text','text'])
  console.log('PASS 监听回放只发文件、60 秒去重、预览图失败单独补发、显式来源发全套')
  await m.request({op:'stop',id,room})
  assert.equal((await status()).accounts[0].watches.length,0)
  await m.request({op:'removeGroup',id,room})
  await assert.rejects(m.request({op:'test',id,room,confirm:room}))
  const second=await m.request({op:'save',name:'另一账号',qq:'880009',token:'',url:'ws://127.0.0.1:'+ (port===7001?7002:7001),enabled:false})
  assert.equal(second.accounts.length,2)
  await m.request({op:'private',id:second.selected,room})
  await assert.rejects(m.request({op:'private',id,room}))
  await m.request({op:'group',id:second.selected,room,admins:[]})
  await assert.rejects(m.request({op:'group',id,room,admins:[]}))
  await m.request({op:'delete',id:second.selected})
  await m.request({op:'enable',id,enabled:false})
  login='880003'
  await m.request({op:'enable',id,enabled:true})
  await wait(async()=> (await status()).logs.some(v=>v.message.includes('不一致')))
  assert.equal(await ready(),false)
  assert.equal(token,auth)
  console.log('PASS',server?'loopback WS':'mock','鉴权、群授权、去重、图文和回放、监听、登录错号、凭据恢复')
}finally{
  m.close()
  ws?.terminate()
  server?.close()
  if (path.dirname(dir)===path.resolve(os.tmpdir()) && path.basename(dir).startsWith('wh-qq-'))
    fs.rmSync(dir,{recursive:true,force:true})
}
