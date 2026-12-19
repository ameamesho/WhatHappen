// Desktop only. Never insert package metadata as markup.
;(() => {
  const pane=document.getElementById('stPanePlugins')
  if (!pane) return
  const make=(tag,text='',cls='')=>{
    const el=document.createElement(tag)
    el.textContent=text
    el.className=cls
    return el
  }
  const style=make('style',`
    #stPanePlugins {font-size:13px;line-height:1.6;overflow-wrap:anywhere}
    #stPanePlugins .wh-drop {border:1px dashed var(--border);border-radius:12px;padding:18px;
      display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
    #stPanePlugins .wh-over {border-color:currentColor;background:var(--surface-2)}
    #stPanePlugins .wh-meta {color:var(--muted);font-size:12px}
    #stPanePlugins .wh-actions {display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
    #stPanePlugins .wh-note {margin:12px 0}
    #stPanePlugins .wh-danger {color:var(--danger)}
    #stPanePlugins .wh-enabled {color:var(--accent)}
    #stPanePlugins .wh-desc {margin-top:8px;color:var(--text-sub)}
  `)
  const drop=make('div','','wh-drop'), picker=make('input'), note=make('div','','wh-note')
  const list=make('div'), info=make('div')
  picker.type='file'
  picker.accept='.whp'
  picker.hidden=true
  note.setAttribute('role','status')
  info.append(make('strong','拖入 .whp 插件包安装或更新'),make('div','单个文件不超过 16 MB','wh-meta'))
  const button=(label,fn,cls='')=>{
    const el=make('button',label,cls)
    el.type='button'
    el.onclick=fn
    return el
  }
  drop.append(info,button('安装本地插件',()=>picker.click(),'on'),picker)
  pane.append(style,drop,note,list)
  let current=[],busy=false
  async function request(op,id='',body) {
    const response=await fetch('plugins',{method:'POST',body,headers:{
      'X-RaidScope':'desktop','X-Plugin-Action':op,'X-Plugin-Id':id
    }})
    const result=await response.json()
    if (!response.ok) throw Error(result.error)
    return result
  }
  function render({plugins,pending,failures}) {
    current=plugins
    note.className='wh-note'
    note.textContent=[...failures,pending?'更改已保存，请完全退出程序（含托盘图标）后重新启动使其生效。':'',
      '已安装 '+plugins.length+' 个 · 已启用 '+plugins.filter(p=>p.enabled).length+' 个'].filter(Boolean).join('　')
    list.replaceChildren()
    if (!plugins.length) list.append(make('div','暂未安装副本插件。当前仅提供基础回放，安装对应副本插件后即可查看机制解析与失误复盘。','st-card'))
    for (const {manifest:m,enabled} of plugins) {
      const card=make('article','','st-card'),head=make('div','','st-card-head')
      const matches=plugins.filter(p=>p.enabled && (p.manifest.zone===m.zone ||
        p.manifest.fflogs.some(id=>m.fflogs.includes(id))))
      const preferred=matches[0]?.manifest.id===m.id
      head.append(make('strong',m.name+' · v'+m.version),
        make('span',enabled?(preferred&&matches.length>1?'默认使用 · 已启用':'已启用'):'已禁用',enabled?'wh-enabled':'wh-meta'))
      const sources=m.sources.map(s=>s==='act'?'本地 ACT':'FFLogs').join(' / ')
      card.append(head,make('div','作者：'+m.author+'　支持：'+sources,'wh-meta'))
      if (m.changes) card.append(make('div',m.changes,'wh-desc'))
      const actions=make('div','','wh-actions')
      actions.append(button(enabled?'禁用':'启用',()=>run(enabled?'disable':'enable',m.id)))
      if (enabled && matches.length>1 && !preferred) actions.append(button('设为默认',()=>run('prefer',m.id)))
      actions.append(button('更新',()=>{picker.dataset.target=m.id;picker.click()}),
        button('卸载',()=>{
          if (confirm('确定要卸载「'+m.name+'」插件吗？\n卸载后不影响已导出的离线回放，日后也可重新安装恢复。')) run('remove',m.id)
        },'wh-danger'))
      card.append(actions)
      list.append(card)
    }
  }
  async function run(op,id='',file) {
    if (busy) return
    busy=true
    try {
      if (op==='install') {
        if (!file || !/\.whp$/i.test(file.name) || file.size>16777216) throw Error('请选择不超过 16 MB 的 .whp 插件包')
        const m=await request('inspect','',file)
        if (id && id!==m.id) throw Error('所选文件不是同一个副本的插件，请核对后再更新')
        const old=current.find(p=>p.manifest.id===m.id)
        if (!confirm((old?'更新「'+m.name+'」（v'+old.manifest.version+' → v'+m.version+'）？':'安装「'+m.name+'」（v'+m.version+'）？')+'\n作者：'+m.author+(m.changes?'\n'+m.changes:''))) return
      }
      render(await request(op,id,file))
    } catch(e) {
      note.textContent=e.message
      note.className='wh-note wh-danger'
    } finally {busy=false}
  }
  picker.onchange=()=>{
    const file=picker.files[0]
    picker.value=''
    if (file) run('install',picker.dataset.target,file)
    delete picker.dataset.target
  }
  picker.oncancel=()=>delete picker.dataset.target
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('wh-over')}
  drop.ondragleave=()=>drop.classList.remove('wh-over')
  drop.ondrop=e=>{
    e.preventDefault()
    drop.classList.remove('wh-over')
    run('install','',e.dataTransfer.files.length===1?e.dataTransfer.files[0]:null)
  }
  pane.addEventListener('activate',()=>run('list'))
})()
