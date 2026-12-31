// Desktop only. The server resolves all downloads from the signed catalog.
;(()=>{
  const pane=document.getElementById('stPaneUpdates')
  if(!pane) return
  function node(tag,text='',cls=''){
    const e=document.createElement(tag)
    e.textContent=text
    e.className=cls
    return e
  }
  const style=node('style',`
    #stPaneUpdates{font-size:13px;line-height:1.65;overflow-wrap:anywhere}
    #stPaneUpdates .muted{color:var(--text-sub);font-size:12px}
    #stPaneUpdates .options{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:12px}
    #stPaneUpdates label{display:flex;gap:6px;align-items:center}
    #stPaneUpdates h3{margin:18px 0 8px;font-size:13px}
    #stPaneUpdates .bad{color:var(--danger)}
    #stPaneUpdates .state{color:var(--accent);font-weight:600}
    #settings.has-updates::after{content:'';display:inline-block;width:7px;height:7px;margin-left:6px;background:var(--accent);border-radius:50%;vertical-align:middle}
  `)
  pane.parentNode.append(style)
  const notice=node('div'),body=node('div')
  notice.setAttribute('role','status')
  pane.append(body,notice)
  let busy=false,timer,last
  const button=(text,click)=>{
    const b=node('button',text,'on')
    b.type='button'
    b.onclick=click
    return b
  }
  function render(s){
    last=s
    const count=s.items.filter(a=>a.action!=='current').length
    const dot=document.getElementById('stUpdateDot')
    dot.hidden=!count
    dot.textContent=count
    document.getElementById('settings').classList.toggle('has-updates',count>0)
    const top=node('div','','st-card'),row=node('div','','st-card-head')
    row.append(node('strong','WhatHappen  '+s.version),button('检查更新',()=>run('check')))
    const options=node('div','','options')
    const auto=node('input'),label=node('label','启动时自动检查')
    auto.type='checkbox'
    auto.checked=s.auto
    auto.onchange=()=>run(auto.checked?'auto':'manual')
    label.prepend(auto)
    const channel=node('select')
    channel.add(new Option('正式版','stable'))
    channel.add(new Option('正式版和测试版','preview'))
    channel.value=s.channel
    channel.onchange=()=>run(channel.value)
    const title=node('label','更新渠道')
    title.append(channel)
    options.append(label,title)
    const status=s.pending?'正在重启并安装本体…':s.busy?'正在检查更新…':s.checked?
      '上次检查 '+new Date(s.checked).toLocaleString()+' · '+(count?'有 '+count+' 项可用':'已是最新版本'):'尚未检查'
    top.append(row,node('div',status,'muted'),options)
    if(s.error||s.rollback) top.append(node('div',[s.error,s.rollback].filter(Boolean).join(' '),'bad'))
    body.replaceChildren(top)
    for(const [heading,items] of [
      ['程序本体',s.items.filter(a=>a.id==='core'&&a.action==='upgrade')],
      ['插件更新',s.items.filter(a=>a.id!=='core'&&a.action==='upgrade')],
      ['可安装的新副本',s.items.filter(a=>a.action==='new')],
      ['已安装的副本',s.items.filter(a=>a.id!=='core'&&a.action==='current')]]){
      if(!items.length) continue
      body.append(node('h3',heading))
      for(const a of items){
        const core=a.id==='core',card=node('article','','st-card'),head=node('div','','st-card-head')
        const ver=a.action==='current'?a.local:(a.local?a.local+' → ':'')+a.version
        head.append(node('strong',a.name+' · '+ver+(a.channel==='preview'?' · 测试版':'')))
        if(a.blocked) head.append(node('span','需要本体 '+a.minCore+' 或更高版本','bad'))
        else if(core&&!s.portable) head.append(node('span','开发目录由同步工具更新','muted'))
        else if(a.action==='current') head.append(node('span','已安装','state'))
        else {
          const action=core?'更新并重启':a.local?'更新插件':'安装插件'
          head.append(button(action,()=>{
            if(confirm(action+'「'+a.name+' '+a.version+'」？\n'+(core?'下载校验完成后程序将退出并重新启动。':'安装后需完全退出并重新打开程序。')))
              run('install',a)
          }))
        }
        card.append(head)
        if(a.action!=='current') card.append(node('div',a.changes,'muted'))
        body.append(card)
      }
    }
    body.append(node('div','从 GitHub 获取签名目录。只在确认后下载安装，战斗中暂停安装。','muted'))
    if(s.busy) timer=setTimeout(()=>run('status'),1200)
  }
  async function run(op,item){
    if(busy) return
    clearTimeout(timer)
    busy=true
    notice.textContent=op==='install'?'正在下载并校验，请稍候…':op==='check'?'正在检查更新…':''
    notice.className='state'
    body.inert=true
    try{
      const r=await fetch('updates',{method:'POST',headers:{'X-RaidScope':'desktop','X-Update-Action':op,
        'X-Update-Id':item?.id||'','X-Update-Version':item?.version||''}})
      const s=await r.json()
      if(!r.ok) throw Error(s.error)
      render(s)
      notice.textContent=op==='install'&&!s.pending?'已安装。请完全退出程序（含托盘）后重新打开。':''
    }catch(e){
      if(last) render(last)
      notice.className='bad'
      notice.textContent=e.message
    }finally{body.inert=false;busy=false}
  }
  pane.addEventListener('activate',()=>run('status'))
  run('status')
})()

