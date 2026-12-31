const el = (id) => document.getElementById(id)
let playing = false,
  key = '',
  list = '',
  generation = 0,
  pinnedTip = null,
  popSelectedKey = null,
  suppressClick = false,
  isDragging = false

function applyTheme(next) {
  const mode = next === 'light' ? 'light' : 'dark'
  document.documentElement.dataset.theme = mode
  const btn = el('themeToggle')
  if (btn) btn.textContent = mode === 'dark' ? '纯白' : '纯黑'
  try {
    localStorage.setItem('raidscope-theme', mode)
  } catch {}
  setTheme(mode)
}
try {
  const saved = localStorage.getItem('raidscope-theme')
  if (saved === 'light' || saved === 'dark') applyTheme(saved)
} catch {}
if (el('themeToggle'))
  el('themeToggle').onclick = () =>
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')

function canvasPos(e) {
  const r = cv.getBoundingClientRect(),
    s = Math.min(r.width / 1380, r.height / 850)
  return {
    x: (e.clientX - r.left - r.width / 2) / s + 690,
    y: (e.clientY - r.top - r.height / 2) / s + 425,
    r,
    s,
  }
}
function canvasToClient(cx, cy) {
  const r = cv.getBoundingClientRect(),
    s = Math.min(r.width / 1380, r.height / 850)
  return {
    x: r.left + r.width / 2 + (cx - 690) * s,
    y: r.top + r.height / 2 + (cy - 425) * s,
  }
}
function hitBuff(x, y) {
  for (let i = buffHits.length - 1; i >= 0; i--) {
    const h = buffHits[i]
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h
  }
  return null
}
function showTip(hit) {
  const tip = el('buffTip')
  if (!tip || !hit) return
  tip.replaceChildren()
  if (hit.type === 'more') {
    const label = document.createElement('span')
    label.className = 'tip-name'
    label.textContent = '其余 ' + hit.count + ' 个状态（点击展开）'
    tip.append(label)
  } else {
    const src = data?.images?.[hit.iconId]
    if (src) {
      const im = document.createElement('img')
      im.src = src
      im.alt = ''
      tip.append(im)
    }
    const name = document.createElement('span')
    name.className = 'tip-name'
    name.textContent = hit.name
    const dur = document.createElement('span')
    dur.className = 'tip-time' + (hit.rem < 3000 ? ' urgent' : '')
    dur.textContent = fmtBuffFull(hit.rem)
    tip.append(name, dur)
  }
  tip.classList.add('open')
  const anchor = canvasToClient(hit.x + hit.w / 2, hit.y)
  const tw = tip.offsetWidth || 120
  const th = tip.offsetHeight || 34
  const left = Math.max(8, Math.min(window.innerWidth - tw - 8, anchor.x - tw / 2))
  const top = anchor.y - th - 8 >= 8 ? anchor.y - th - 8 : anchor.y + 42
  tip.style.left = left + 'px'
  tip.style.top = top + 'px'
}
function hideTip() {
  const tip = el('buffTip')
  if (tip) tip.classList.remove('open')
}
function closePopover(redraw = true) {
  const wasOpen = openOverflow >= 0
  openOverflow = -1
  popSelectedKey = null
  const pop = el('buffPopover')
  if (pop) pop.classList.remove('open')
  if (wasOpen && redraw && data) draw(now)
}
function renderPopover() {
  const pop = el('buffPopover')
  if (!pop || openOverflow < 0 || !data || !data.party[openOverflow]) {
    closePopover(false)
    return
  }
  const a = data.party[openOverflow]
  const buffs = activeBuffs(a, now)
  const hidden = buffs.length > BUFF_SLOTS ? buffs.slice(BUFF_SLOTS - 1) : []
  if (popSelectedKey && !hidden.some((b) => b[3] === popSelectedKey)) popSelectedKey = null

  pop.replaceChildren()
  const head = document.createElement('div')
  head.className = 'pop-head'
  const title = document.createElement('span')
  title.textContent = a.role + ' · 其余 ' + hidden.length + ' 个状态'
  const closeBtn = document.createElement('button')
  closeBtn.className = 'pop-close'
  closeBtn.type = 'button'
  closeBtn.textContent = '×'
  closeBtn.title = '关闭'
  closeBtn.onclick = () => closePopover(true)
  head.append(title, closeBtn)
  pop.append(head)

  const grid = document.createElement('div')
  grid.className = 'pop-grid'
  const detail = document.createElement('div')
  detail.className = 'pop-detail'

  const renderDetail = (b) => {
    detail.replaceChildren()
    if (!b) {
      detail.textContent = '点击或悬停图标查看详细名称'
      return
    }
    const rem = (b[4] ?? b[1]) - now
    const iconId = b[3].split('-')[0]
    const src = data?.images?.[iconId]
    if (src) {
      const im = document.createElement('img')
      im.src = src
      im.alt = ''
      detail.append(im)
    }
    const nm = document.createElement('strong')
    nm.textContent = b[2]
    const tm = document.createElement('span')
    tm.className = 'd-time' + (rem < 3000 ? ' urgent' : '')
    tm.textContent = fmtBuffFull(rem)
    detail.append(nm, tm)
  }

  if (!hidden.length) {
    const empty = document.createElement('div')
    empty.style.gridColumn = '1 / -1'
    empty.style.padding = '10px 4px'
    empty.style.textAlign = 'center'
    empty.style.color = 'var(--muted)'
    empty.style.fontSize = '12.5px'
    empty.textContent = '当前时间点无省略状态'
    grid.append(empty)
  } else {
    for (const b of hidden) {
      const rem = (b[4] ?? b[1]) - now
      const iconId = b[3].split('-')[0]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'pop-item' + (popSelectedKey === b[3] ? ' active' : '')
      btn.title = b[2] + ' · ' + fmtBuffFull(rem)
      const src = data?.images?.[iconId]
      if (src) {
        const im = document.createElement('img')
        im.src = src
        im.alt = b[2]
        btn.append(im)
      } else {
        const fb = document.createElement('div')
        fb.className = 'pop-fallback'
        fb.textContent = b[2].slice(0, 1)
        btn.append(fb)
      }
      const dur = document.createElement('span')
      dur.className = 'pop-dur' + (rem < 3000 ? ' urgent' : '')
      dur.textContent = fmtBuffShort(rem)
      btn.append(dur)
      btn.onmouseenter = () => {
        if (!popSelectedKey) renderDetail(b)
      }
      btn.onmouseleave = () => {
        if (!popSelectedKey) renderDetail(null)
      }
      btn.onclick = (ev) => {
        ev.stopPropagation()
        popSelectedKey = popSelectedKey === b[3] ? null : b[3]
        renderPopover()
      }
      grid.append(btn)
    }
  }
  pop.append(grid)
  renderDetail(hidden.find((b) => b[3] === popSelectedKey) || null)
  pop.append(detail)
  pop.classList.add('open')

  const anchor = canvasToClient(1330, 130 + openOverflow * 81 + 35)
  const pw = pop.offsetWidth || 268
  const ph = pop.offsetHeight || 160
  const left = Math.max(8, Math.min(window.innerWidth - pw - 8, anchor.x - pw))
  const top =
    anchor.y + 42 + ph <= window.innerHeight - 8 ? anchor.y + 40 : Math.max(8, anchor.y - ph - 8)
  pop.style.left = left + 'px'
  pop.style.top = top + 'px'
}

function menu(p) {
  const nav = el('chapters')
  nav.replaceChildren()
  const from = p.from ?? p.start
  const current = p.events.filter(e => e.t >= from && e.t <= p.end)
  function group(label) {
    const row = document.createElement('div')
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', label)
    nav.append(row)
    return row
  }
  function button(row, label, t) {
    const btn = document.createElement('button')
    btn.textContent = label
    btn.dataset.jump = t
    btn.title = label + ' · ' + time(t - p.start)
    btn.onclick = () => seek(t)
    row.append(btn)
    return btn
  }
  if (p.mod !== 'generic' || p.phases.length > 1) {
    const phases = group('阶段')
    for (const [i, [start, phase]] of p.phases.entries()) {
      const end = p.phases[i + 1]?.[0] ?? Infinity
      if (end <= from || start > p.end) continue
      const parent = button(phases, phaseName(p, phase), Math.max(start, from))
      parent.className = 'phase'
      parent.dataset.phase = phase
      const row = group(phaseName(p, phase) + ' 机制')
      row.hidden = true
      parent.setAttribute('aria-expanded', 'false')
      row.className = 'mechanisms'
      row.id = 'mechanisms-' + phase
      parent.setAttribute('aria-controls', row.id)
      for (const c of p.chapters ?? []) {
        if (c.phase === phase && c.t >= from && c.t <= p.end) button(row, c.label, c.t)
      }
      const warnings = current.filter(e => e.warn && e.t >= start && e.t < end)
      if (warnings.length) {
        const btn = button(row, '异常 ×' + warnings.length, warnings[0].t)
        btn.className = 'issue'
        btn.title = '依次跳转本阶段异常'
        btn.onclick = () => seek((warnings.find(e => e.t > now) ?? warnings[0]).t)
      }
    }
  }
}
function parseTimeInput(raw) {
  const s = String(raw || '')
    .trim()
    .replace(/：/g, ':')
  if (!s) return null
  if (s.includes(':')) {
    const parts = s.split(':')
    if (parts.length !== 2) return null
    if (!parts[0] && !parts[1]) return null
    if (!/^\d*$/.test(parts[0]) || !/^\d{0,2}$/.test(parts[1])) return null
    const m = parts[0] ? Number(parts[0]) : 0
    const sec = parts[1] ? Number(parts[1]) : 0
    return (m * 60 + sec) * 1000
  }
  if (!/^\d+$/.test(s)) return null
  if (s.length <= 2) return Number(s) * 1000
  const m = Number(s.slice(0, -2))
  const sec = Number(s.slice(-2))
  return (m * 60 + sec) * 1000
}
function sync() {
  if (!data) return
  for (const b of el('chapters').querySelectorAll('[data-phase]')) {
    const active = +b.dataset.phase === last(data.phases, now)?.[1]
    const row = el(b.getAttribute('aria-controls'))
    if (row.hidden === active) {
      row.hidden = !active
      b.classList.toggle('on', active)
      b.setAttribute('aria-expanded', String(active))
    }
    if (!active) continue
    const buttons = [...row.querySelectorAll('button:not(.issue)')]
    const selected = buttons.findLast(btn => +btn.dataset.jump <= now)
    for (const btn of buttons) {
      if (btn === selected && !btn.hasAttribute('aria-current')) btn.setAttribute('aria-current', 'time')
      else if (btn !== selected) btn.removeAttribute('aria-current')
    }
  }
  el('bar').min = (data.from ?? data.start) - data.start
  el('bar').max = data.end - data.start
  el('bar').value = now - data.start
  const tj = el('timeJump')
  if (tj && document.activeElement !== tj) {
    tj.value = time(now - data.start)
    tj.classList.remove('invalid')
  }
  const tt = el('timeTotal')
  if (tt) tt.textContent = time(data.end - data.start)
  el('play').textContent = playing ? '暂停' : '播放'
  const panel = el('lineReview')
  if (panel) {
    const from = data.from ?? data.start
    const past = data.events.filter((e) => e.t >= from && e.t <= now)
    const logKey =
      data.party.map((a) => a.job).join('') +
      data.start +
      ':' +
      past.length +
      ':' +
      (past.at(-1)?.t ?? '')
    if (panel.logKey !== logKey) {
      panel.logKey = logKey
      panel.replaceChildren()
      if (!past.length) {
        const empty = document.createElement('div')
        empty.className = 'log-empty'
        empty.textContent = time(now - data.start) + '　暂无机制与阵亡日志'
        panel.append(empty)
      } else {
        const makeRow = (ts, textStr, cls, strong, tJump, sub) => {
          const row = document.createElement('div')
          row.className = 'log-row' + (sub ? ' sub' : '') + (cls ? ' ' + cls : '')
          const tm = document.createElement('span')
          tm.className = 'log-time'
          tm.textContent = ts
          const msg = document.createElement(strong ? 'strong' : 'span')
          msg.className = 'log-msg'
          msg.textContent = textStr
          row.append(tm, msg)
          row.onclick = () => seek(tJump)
          return row
        }
        for (const ev of past) {
          const ts = time(ev.t - data.start)
          const rows = encounterViews.get(data.mod)?.logRows?.(ev)
          if (rows) {
            for (const row of rows)
              panel.append(makeRow(ts, row.text, row.cls, row.heading, ev.t, !row.heading))
          } else {
            const label = ev.title + (ev.detail ? '　' + ev.detail : '')
            const cls = ev.warn || ev.death ? 'wrong' : ''
            panel.append(makeRow(ts, label, cls, !!ev.phase, ev.t, false))
            for (const check of ev.checks || [])
              panel.append(makeRow(ts, check.text, check.wrong ? 'wrong' : '', false, ev.t, true))
          }
        }
        panel.scrollTop = panel.scrollHeight
      }
    }
  }
  if (pinnedTip) {
    const found = buffHits.find(
      (h) => h.type === 'buff' && h.partyIndex === pinnedTip.partyIndex && h.key === pinnedTip.key,
    )
    if (found) showTip(found)
    else {
      pinnedTip = null
      if (!hoverHit) hideTip()
    }
  }
  if (openOverflow >= 0) renderPopover()
  const a = data.party[focus]
  el('effects').textContent = a
    ? a.job +
      ' · ' +
      a.name +
      '　' +
      (activeBuffs(a, now)
        .map((b) => b[2] + ' ' + fmtBuffFull((b[4] ?? b[1]) - now))
        .join('　') || '暂无状态')
    : ''
}
async function poll() {
  try {
    const m = await (await fetch('manifest')).json(),
      s = el('pulls')
    window.WhatHappenSettings?.sync(m)
    if (typeof syncFflogsAuth === 'function') syncFflogsAuth(m.fflogs)
    if (generation !== m.generation) {
      generation = m.generation
      list = null
      el('selectInput').textContent = '解析日志'
      el('selectInput').title = '当前来源：' + m.input
      el('selectInput').dataset.input = m.input
      el('lineReview').logKey = ''
      s.value = 'auto'
      key = ''
      focus = -1
      pinnedTip = null
      closePopover(false)
      hideTip()
    }
    const stamp = m.input + ':' + m.rows.map((r) => r.id + r.state).join(',')
    if (stamp !== list) {
      list = stamp
      const prev = s.value
      s.replaceChildren(new Option(m.input === '本地监听' ? '跟随最新战斗' : '最新一场', 'auto'))
      for (const r of m.rows.slice().reverse()) s.add(new Option(r.label, r.id))
      if (m.input !== '本地监听') s.add(new Option('返回本地监听', 'local'))
      s.value = prev
      if (!s.value) s.value = 'auto'
    }
    const r = s.value === 'auto' ? m.rows.at(-1) : m.rows.find((r) => r.id === +s.value)
    const statusEl = el('status')
    const conn = m.connectors || { connected: 0, failed: 0 }
    const okSpan = document.createElement('span')
    okSpan.textContent = '已连接账号:' + conn.connected
    const nodes = [okSpan]
    if (conn.failed > 0) {
      const failSpan = document.createElement('span')
      failSpan.className = 'status-fail'
      failSpan.textContent = '连接失败:' + conn.failed
      nodes.push(failSpan)
    }
    statusEl.replaceChildren(...nodes)
    statusEl.title =
      conn.failed > 0
        ? '已连接 ' + conn.connected + ' 个社交平台账号，' + conn.failed + ' 个连接失败'
        : '已连接 ' + conn.connected + ' 个社交平台账号'
    if (!r) {
      if (data) {
        data = null
        playing = false
        el('play').textContent = '播放'
        el('bar').min = el('bar').max = 0
        const lr = el('lineReview')
        if (lr) {
          lr.logKey = ''
          lr.replaceChildren()
        }
        if (mapZoom || selecting) setZoom(null)
        g.clearRect(0, 0, 1380, 850)
        el('chapters').replaceChildren()
        closePopover(false)
        hideTip()
      }
      return
    }
    const k = generation + '-' + r.id + '-' + r.state
    if (k !== key || r.active) {
      if ((mapZoom || selecting) && k !== key) setZoom(null)
      const selection = s.value
      const p = await (await fetch((r.active && selection === 'auto' ? 'live/' : 'pull/') + r.id)).json()
      if (selection !== s.value) return
      const t = r.active && s.value === 'auto' ? p.end : k === key ? now : p.at
      if (k !== key) {
        el('lineReview').logKey = ''
        playing = false
        focus = -1
        pinnedTip = null
        closePopover(false)
        hideTip()
      }
      await load(p, p.map, t)
      key = k
      menu(p)
      sync()
    }
  } catch {
    el('status').textContent = '等待本地服务…'
  } finally {
    setTimeout(poll, 500)
  }
}
function seek(t, run = false) {
  if (!data) return
  el('pulls').value = data.no
  playing = run
  hoverHit = null
  if (!pinnedTip) hideTip()
  draw(t)
  sync()
}
el('pulls').onchange = () => {
  if (el('pulls').value === 'local' && typeof changeInput === 'function') {
    changeInput('local')
    return
  }
  playing = false
  key = ''
}
el('bar').oninput = (e) => {
  if (data) seek(data.start + Number(e.target.value))
}
const timeJumpEl = el('timeJump')
if (timeJumpEl) {
  let dirty = false
  const commitTimeJump = () => {
    if (!data) return
    const ms = parseTimeInput(timeJumpEl.value)
    dirty = false
    if (ms == null) {
      timeJumpEl.classList.add('invalid')
      setTimeout(() => {
        timeJumpEl.classList.remove('invalid')
        if (data && document.activeElement !== timeJumpEl) timeJumpEl.value = time(now - data.start)
      }, 450)
      return
    }
    timeJumpEl.classList.remove('invalid')
    seek(data.start + ms, playing)
    timeJumpEl.value = time(now - data.start)
  }
  timeJumpEl.addEventListener('focus', () => {
    dirty = false
    timeJumpEl.select()
  })
  timeJumpEl.addEventListener('input', () => {
    dirty = true
    timeJumpEl.classList.remove('invalid')
    if (timeJumpEl.value.includes('：')) {
      const pos = timeJumpEl.selectionStart
      timeJumpEl.value = timeJumpEl.value.replace(/：/g, ':')
      if (pos != null) timeJumpEl.setSelectionRange(pos, pos)
    }
  })
  timeJumpEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commitTimeJump()
      timeJumpEl.blur()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      dirty = false
      timeJumpEl.classList.remove('invalid')
      if (data) timeJumpEl.value = time(now - data.start)
      timeJumpEl.blur()
    }
  })
  timeJumpEl.addEventListener('blur', () => {
    if (dirty) commitTimeJump()
    else if (data) timeJumpEl.value = time(now - data.start)
  })
}
el('back').onclick = () => seek(now - 5000)
el('next').onclick = () => seek(now + 5000)
el('play').onclick = () => {
  if (data) seek(now >= data.end ? data.start : now, !playing)
}
if (el('aoes'))
  el('aoes').onclick = () => {
    showAoes = !showAoes
    el('aoes').classList.toggle('on', showAoes)
    draw(now)
  }
el('trail').onclick = () => {
  trail = !trail
  el('trail').classList.toggle('on', trail)
  draw(now)
}
const exportDialog = el('exportDialog')
if (el('exportMenu') && exportDialog) {
  el('exportMenu').onclick = () => {
    playing = false
    closePopover(false)
    hideTip()
    sync()
    const hasData = !!data
    const exportDir = window.WhatHappenSettings?.getExportDir?.()
    el('exportInfo').textContent = !hasData
      ? '当前暂无可导出的战斗记录'
      : data.from != null
        ? '#' + data.no + ' ' + data.zone.name + ' · 离线回放'
        : '#' +
          data.no +
          ' ' +
          data.zone.name +
          ' · ' +
          time(data.end - data.start) +
          (exportDir ? ' · 保存至：' + exportDir : '')
    for (const id of ['export', 'full', 'save']) {
      const b = el(id)
      if (b) b.disabled = !hasData
    }
    exportDialog.showModal()
  }
  el('exportCancel').onclick = () => exportDialog.close()
}
el('save').onclick = () => {
  if (!data) return
  if (window.WhatHappenSettings?.exportToDirectory) {
    if (exportDialog?.open) exportDialog.close()
    void window.WhatHappenSettings.exportToDirectory('png', {
      start: data.start,
      timeMs: Math.floor(now - data.start),
      pngDataUrl: cv.toDataURL(),
    }).catch(() => {})
    return
  }
  const a = document.createElement('a')
  a.href = cv.toDataURL()
  a.download = 'WhatHappen-' + data.no + '-' + Math.floor(now - data.start) + '.png'
  a.click()
  if (exportDialog?.open) exportDialog.close()
}

// Frame the rectangle at the canvas aspect ratio, keeping the entire selection visible.
const zoomButton = el('zoomMap')
let selecting = false, boxStart = null
function setZoom(next, armed=false) {
  mapZoom = next
  selecting = armed
  boxStart = null
  cv.classList.toggle('selecting',armed)
  cv.style.cursor = ''
  zoomButton.classList.toggle('expanded',!!next)
  zoomButton.setAttribute('aria-pressed',String(armed || !!next))
  const label = next ? '还原地图' : armed ? '取消框选' : '框选放大地图'
  zoomButton.title = zoomButton.ariaLabel = label
  zoomButton.querySelector('span').textContent = next ? next.scale.toFixed(1)+'× · 还原' : armed ? '拖动框选 · 取消' : ''
  el('zoomPlus').style.display = armed || next ? 'none' : ''
  hoverHit = pinnedTip = null
  closePopover(false)
  hideTip()
  if (data) draw(now)
}
zoomButton.onclick = () => {
  if (selecting || mapZoom) return setZoom(null)
  if (!data) return
  playing = false
  sync()
  setZoom(null,true)
}
function rectangle(e) {
  const end=canvasPos(e)
  const x=Math.max(32,Math.min(720,end.x)), y=Math.max(80,Math.min(764,end.y))
  const w=Math.abs(x-boxStart.x), h=Math.abs(y-boxStart.y)
  if (w<5 || h<5) return null
  const scale=Math.min(1380/w,850/h,24)
  return {x:(x+boxStart.x)/2,y:(y+boxStart.y)/2,scale}
}
cv.addEventListener('pointerdown',e=>{
  if (!selecting || !data) return
  e.stopImmediatePropagation()
  const {x,y}=canvasPos(e)
  if (boxStart || e.button!==0 || x<32 || x>720 || y<80 || y>764) return
  playing=false
  boxStart={x,y,id:e.pointerId}
  cv.setPointerCapture(e.pointerId)
})
cv.addEventListener('pointermove',e=>{
  if (!selecting) return
  e.stopImmediatePropagation()
  if (!boxStart || boxStart.id!==e.pointerId) return
  draw(now)
  const frame=rectangle(e)
  if (!frame) return
  const w=1380/frame.scale,h=850/frame.scale
  const x=frame.x-w/2,y=frame.y-h/2
  g.save()
  g.beginPath()
  g.rect(32,80,688,684)
  g.clip()
  g.beginPath()
  g.rect(32,80,688,684)
  g.rect(x,y,w,h)
  g.fillStyle='#0009'
  g.fill('evenodd')
  g.lineWidth=2
  g.strokeStyle='#69f4de'
  g.strokeRect(x,y,w,h)
  g.restore()
})
cv.addEventListener('pointerup',e=>{
  if (!boxStart || e.pointerId!==boxStart.id) return
  e.stopImmediatePropagation()
  const frame=rectangle(e)
  suppressClick=true
  setTimeout(()=>suppressClick=false,0)
  setZoom(frame,!frame)
})
cv.addEventListener('pointercancel',()=>{ if(selecting) setZoom(null) })
cv.addEventListener('pointermove', (e) => {
  if (isDragging || !data) return
  const { x, y } = canvasPos(e)
  const hit = hitBuff(x, y)
  if (hit) {
    const changed =
      !hoverHit ||
      hoverHit.type !== hit.type ||
      hoverHit.partyIndex !== hit.partyIndex ||
      hoverHit.key !== hit.key
    if (changed) {
      hoverHit = hit
      draw(now)
    }
    showTip(hit)
    cv.style.cursor = 'pointer'
    return
  }
  if (hoverHit) {
    hoverHit = null
    draw(now)
  }
  if (!pinnedTip) hideTip()
  const onRow = !mapZoom && x >= 760 && x < 1341 && y >= 130 && y < 130 + data.party.length * 81
  const onPlayer = (mapZoom || x < 746) && playerHits.some((h) => Math.hypot(x - h.x, y - h.y) <= h.r)
  cv.style.cursor = onRow || onPlayer ? 'pointer' : ''
})

cv.addEventListener('pointerleave', () => {
  if (hoverHit) {
    hoverHit = null
    if (data) draw(now)
  }
  if (!pinnedTip) hideTip()
})

cv.addEventListener('click', (e) => {
  if (suppressClick || selecting) {
    suppressClick = false
    return
  }
  if (!data) return
  const { x, y } = canvasPos(e)
  const hit = hitBuff(x, y)
  if (hit) {
    if (hit.type === 'more') {
      pinnedTip = null
      hideTip()
      const next = openOverflow === hit.partyIndex ? -1 : hit.partyIndex
      openOverflow = next
      popSelectedKey = null
      draw(now)
      if (next >= 0) renderPopover()
      else el('buffPopover')?.classList.remove('open')
      return
    }
    closePopover(false)
    const same = pinnedTip && pinnedTip.partyIndex === hit.partyIndex && pinnedTip.key === hit.key
    pinnedTip = same ? null : { partyIndex: hit.partyIndex, key: hit.key }
    if (pinnedTip) showTip(hit)
    else hideTip()
    draw(now)
    return
  }
  pinnedTip = null
  hideTip()
  closePopover(false)

  if (!mapZoom && x >= 760) {
    const i = Math.floor((y - 130) / 81)
    focus = i >= 0 && i < data.party.length && focus !== i ? i : -1
    draw(now)
    sync()
    return
  }
  for (let k = playerHits.length - 1; k >= 0; k--) {
    const h = playerHits[k]
    if (Math.hypot(x - h.x, y - h.y) <= h.r) {
      focus = focus === h.i ? -1 : h.i
      draw(now)
      sync()
      return
    }
  }
  if (focus !== -1) {
    focus = -1
    draw(now)
    sync()
  }
})

document.addEventListener('click', (e) => {
  const pop = el('buffPopover')
  if (openOverflow >= 0 && pop && !pop.contains(e.target) && e.target !== cv) closePopover(true)
  if (pinnedTip && e.target !== cv) {
    pinnedTip = null
    hideTip()
  }
})
window.addEventListener('resize', () => {
  if (openOverflow >= 0) renderPopover()
  if (pinnedTip) hideTip()
})
window.addEventListener(
  'scroll',
  () => {
    if (openOverflow >= 0) renderPopover()
    if (!pinnedTip) hideTip()
    else hideTip()
  },
  { passive: true },
)

const wayDialog = el('wayDialog')
let editing
function fillWays(points) {
  for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) el('way' + i + j).value = points[i]?.[j] ?? ''
}
function selectWays() {
  const group = editing.cfg.groups[+el('waySelect').value]
  fillWays(group?.points || [])
  el('wayName').value = group && !group.builtin ? group.name : ''
  el('wayDelete').disabled = !group || !!group.builtin
  el('wayNotice').textContent = ''
}
el('waySelect').onchange = selectWays
el('wayCancel').onclick = () => wayDialog.close()
el('wayEdit').onclick = () => {
  if (!data) return
  playing = false
  closePopover(false)
  hideTip()
  sync()
  const cfg = data.waymarks || { groups: [], mode: 'auto', selected: 0 }
  const log = last(data.marks, now)?.[1] || {}
  editing = { cfg, log, start: data.start, offline: data.from != null }
  el('wayInfo').textContent = data.zone.name
  el('wayApply').textContent = editing.offline ? '应用到本页' : '保存并应用'
  el('waySelect').replaceChildren(
    ...cfg.groups.map((g, i) => new Option(g.name, i)),
    new Option('＋ 新建标点组', cfg.groups.length),
  )
  el('waySelect').value = cfg.selected
  el('wayMode').value = cfg.mode
  el('wayCopy').disabled = !Object.keys(log).length
  const grid = el('wayGrid')
  grid.replaceChildren()
  for (const label of ['', 'X', 'Y', '', '', 'X', 'Y']) {
    const b = document.createElement('b')
    b.textContent = label
    grid.append(b)
  }
  for (let k = 0; k < 4; k++)
    for (const i of [k, k + 4]) {
      if (i >= 4) grid.append(document.createElement('span'))
      const b = document.createElement('b')
      b.textContent = 'ABCD1234'[i]
      b.style.color = ['#f87171', '#facc15', '#60a5fa', '#c084fc'][k]
      grid.append(b)
      for (let j = 0; j < 2; j++) {
        const input = document.createElement('input')
        input.id = 'way' + i + j
        input.type = 'number'
        input.step = 'any'
        input.setAttribute('aria-label', b.textContent + ' ' + 'XY'[j])
        grid.append(input)
      }
    }
  selectWays()
  wayDialog.showModal()
}
el('wayCopy').onclick = () => fillWays(editing.log)
async function applyWays(remove) {
  const { cfg, start, offline } = editing
  let selected = Number(el('waySelect').value),
    mode = el('wayMode').value
  const groups = cfg.groups.slice(),
    group = groups[selected]
  const notice = el('wayNotice')
  try {
    if (!data || data.start !== start) throw Error('战斗已切换，请重新打开标点组')
    let name = el('wayName').value.trim(),
      points
    if (remove) {
      if (!group || group.builtin) return
      if (!confirm('删除标点组「' + group.name + '」？')) return
      groups.splice(selected, 1)
    } else {
      const coords = Array.from({ length: 8 }, (_, i) => {
        const inputs = [el('way' + i + '0'), el('way' + i + '1')]
        if (inputs.every((input) => !input.value && !input.validity.badInput)) return null
        if (
          inputs.some(
            (input) => !Number.isFinite(input.valueAsNumber) || Math.abs(input.valueAsNumber) > 10000,
          )
        )
          throw Error('请完整填写 ' + 'ABCD1234'[i] + ' 的 X、Y')
        return inputs.map((input) => input.valueAsNumber)
      })
      const changed = JSON.stringify(coords) !== JSON.stringify(group?.points || Array(8).fill(null))
      if (mode !== 'log' && (changed || (name && name !== group?.name))) {
        if (!coords.some(Boolean)) throw Error('请至少填写一个标点')
        if (!name) name = offline ? '本页自定义' : ''
        if (!name) throw Error('填写新组名即可保留预设并另存')
        const i = groups.findIndex((g) => g.name === name)
        if (groups[i]?.builtin) throw Error('预设不可覆盖，请使用新组名')
        if (i >= 0 && i !== selected && !confirm('更新已有标点组「' + name + '」？')) return
        selected = i < 0 ? groups.length : i
        points = coords
        groups[selected] = { name, points }
      } else if (!group) {
        if (mode !== 'log' && (!groups.length || mode === 'only'))
          throw Error('请填写坐标或选择已有标点组')
        selected = 0
      }
    }
    let next
    if (offline) next = { mode: remove ? 'auto' : mode, selected: remove ? 0 : selected, groups }
    else {
      const res = await fetch('waymarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start, mode, selected, name, points, remove }),
      })
      if (!res.ok) throw Error(res.status === 409 ? '战斗已切换' : await res.text())
      next = await res.json()
    }
    if (data?.start === start) {
      data.waymarks = next
      draw(now)
      sync()
    }
    wayDialog.close()
  } catch (e) {
    notice.textContent = e.message
  }
}
el('wayApply').onclick = () => applyWays(false)
el('wayDelete').onclick = () => applyWays(true)
onkeydown = (e) => {
  if (e.key === 'Escape') {
    if ((mapZoom || selecting) && !document.querySelector('dialog[open]')) return setZoom(null)
    if (openOverflow >= 0) closePopover(true)
    if (pinnedTip) {
      pinnedTip = null
      hideTip()
    }
    return
  }
  if (document.querySelector('dialog[open]')) return
  if (e.target.tagName === 'SELECT' || (e.target.tagName === 'INPUT' && e.target.type !== 'range'))
    return
  const btn = { ' ': 'play', ArrowLeft: 'back', ArrowRight: 'next' }[e.key]
  if (btn) {
    e.preventDefault()
    el(btn).click()
  }
}
let prev = performance.now()
function animate(t) {
  if (playing && data) {
    draw(now + Math.min(100, Math.max(0, t - prev)) * Number(el('rate').value))
    if (now >= data.end) playing = false
    sync()
  }
  prev = t
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
// Desktop only
window.WhatHappenRefreshFight = () => {
  key = ''
}
;(() => {
  if (typeof EventSource !== 'function') return
  const es = new EventSource('events')
  es.addEventListener('shutdown', () => {
    es.close()
    window.close()
  })
  window.addEventListener('pagehide', () => es.close())
})()
const sourceBox = el('inputDialog'),
  remoteFight = el('remoteFight'),
  reportUrl = el('reportUrl')
el('selectInput').hidden = false
el('selectInput').onclick = () => {
  el('inputMsg').textContent = ''
  sourceBox.showModal()
}
el('closeInput').onclick = () => sourceBox.close()
el('useFile').onclick = () => el('actFile').click()
reportUrl.oninput = () => {
  remoteFight.hidden = el('openFight').hidden = true
}
reportUrl.onkeydown = (e) => {
  if (e.key === 'Enter') el('getFights').click()
}
async function changeInput(route, body) {
  const msg = el('inputMsg')
  const controls = sourceBox.querySelectorAll('button:enabled,input:enabled,select:enabled')
  for (const n of controls) n.disabled = true
  sourceBox.oncancel = (e) => e.preventDefault()
  msg.textContent =
    route === 'import'
      ? '正在本机解析 ACT 日志…'
      : route === 'local'
        ? '切换中…'
        : '正在读取 FFLogs…'
  try {
    const res = await fetch(route, { method: 'POST', headers: { 'X-RaidScope': 'desktop' }, body })
    if (!res.ok) throw Error(await res.text())
    if (route === 'fights') {
      const fights = await res.json()
      if (!fights.length) throw Error('没有找到战斗')
      remoteFight.replaceChildren(
        ...fights
          .reverse()
          .map(
            (f) =>
              new Option(
                '#' +
                  f.fight +
                  '　' +
                  time(f.seconds * 1000) +
                  '　P' +
                  (f.phase || 1) +
                  '　' +
                  (f.kill ? '通关' : '团灭'),
                f.fight,
              ),
          ),
      )
      const selected = reportUrl.value.match(/[?#&]fight=(\d+)/)?.[1]
      if (fights.some((f) => String(f.fight) === selected)) remoteFight.value = selected
      remoteFight.hidden = el('openFight').hidden = false
      msg.textContent = '共读取到 ' + fights.length + ' 场战斗，场次编号与 FFLogs 网页一致。'
    } else {
      playing = false
      if (sourceBox.open) sourceBox.close()
      msg.textContent = '已切换战斗来源'
    }
  } catch (e) {
    msg.textContent = e.message
  } finally {
    for (const n of controls) n.disabled = false
    sourceBox.oncancel = null
  }
}
el('actFile').onchange = (e) => {
  const file = e.target.files[0]
  if (file) changeInput('import', file)
  e.target.value = ''
}
el('getFights').onclick = () => changeInput('fights', JSON.stringify({ url: reportUrl.value.trim() }))
el('openFight').onclick = () =>
  changeInput('report', JSON.stringify({ url: reportUrl.value.trim(), fight: remoteFight.value }))
let fflogsState = null
function syncFflogsAuth(info) {
  if (!info) return
  fflogsState = info
  const badge = el('fflogsAuthBadge')
  const btn = el('fflogsAuthBtn')
  if (!badge || !btn) return
  if (info.loggedIn) {
    badge.textContent = info.mode === 'oauth' ? '已登录 · ' + info.user : '已配置密钥'
    badge.className = 'ff-badge ok'
    btn.textContent = info.mode === 'oauth' ? '退出' : '改用网页登录'
  } else {
    badge.textContent = info.pending ? '等待浏览器授权…' : '未登录'
    badge.className = 'ff-badge'
    btn.textContent = '登录 FFLogs'
  }
}
if (el('fflogsAuthBtn')) {
  el('fflogsAuthBtn').onclick = async () => {
    const msg = el('inputMsg')
    try {
      if (fflogsState?.mode === 'oauth') {
        const res = await fetch('fflogs-logout', { method: 'POST', headers: { 'X-RaidScope': 'desktop' } })
        const data = await res.json()
        if (!res.ok) throw Error(data.error || '退出失败')
        syncFflogsAuth(data.fflogs)
        msg.textContent = '已退出 FFLogs 登录'
      } else {
        msg.textContent = '正在打开浏览器进行 FFLogs 登录授权…'
        const res = await fetch('fflogs-login', { method: 'POST', headers: { 'X-RaidScope': 'desktop' } })
        const data = await res.json()
        if (!res.ok) throw Error(data.error || '无法启动 FFLogs 登录')
        msg.textContent = '请在打开的浏览器中完成 FFLogs 登录授权。'
      }
    } catch (e) {
      msg.textContent = e.message
    }
  }
}
el('full').onclick = () => {
  if (!data) return
  if (exportDialog?.open) exportDialog.close()
  if (window.WhatHappenSettings?.exportToDirectory) {
    void window.WhatHappenSettings.exportToDirectory('full', { start: data.start }).catch(() => {})
  } else location.href = 'export/' + data.start + '/full'
}
el('export').onclick = () => {
  if (!data) return
  if (exportDialog?.open) exportDialog.close()
  if (window.WhatHappenSettings?.exportToDirectory) {
    void window.WhatHappenSettings.exportToDirectory('clip', { start: data.start }).catch(() => {})
  } else location.href = 'export/' + data.start
}
function rowAt(e) {
  if (mapZoom || selecting) return -1
  const { x, y } = canvasPos(e)
  return x >= 760 && x < 1340 && y >= 130 && y < 778 ? Math.floor((y - 130) / 81) : -1
}
let drag
cv.addEventListener('pointerdown', (e) => {
  const { x, y } = canvasPos(e)
  if (hitBuff(x, y)?.type === 'more') return
  const i = rowAt(e)
  if (i < 0 || data?.party.length !== 8) return
  drag = { i, key: data.rosterKey, start: data.start, startY: e.clientY, moved: false }
  cv.setPointerCapture(e.pointerId)
})
cv.addEventListener('pointermove', (e) => {
  if (!drag || !data) return
  const j = rowAt(e)
  if (!drag.moved && (j !== drag.i || Math.abs(e.clientY - drag.startY) > 5)) {
    drag.moved = true
    isDragging = true
    hoverHit = null
    hideTip()
    closePopover(false)
  }
  if (!drag.moved) return
  draw(now)
  if (j >= 0) {
    strokeBox(760.5, 130.5 + j * 81, 580, 74, getTheme().focusBorder, 8, 2)
  }
  cv.style.cursor = 'grabbing'
})
function cancelDrag() {
  drag = null
  isDragging = false
  cv.style.cursor = ''
  if (data) draw(now)
}
cv.addEventListener('pointercancel', cancelDrag)
cv.addEventListener('pointerup', async (e) => {
  if (!drag) return
  const { i, key: rosterKey, start, moved } = drag,
    j = rowAt(e)
  cancelDrag()
  if (moved) {
    suppressClick = true
    setTimeout(() => (suppressClick = false), 0)
  }
  if (!moved || i === j || j < 0 || start !== data?.start || data.rosterKey !== rosterKey) return
  const order = data.party.map((a) => a.number)
  order.splice(j, 0, order.splice(i, 1)[0])
  const code = Array.from({ length: 8 }, (_, k) => order.indexOf(k + 1) + 1).join('')
  const res = await fetch('roles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ start, key: rosterKey, code }),
  })
  if (!res.ok) {
    el('effects').textContent = '阵容变化，请重新调整'
    return
  }
  if (data?.start === start) {
    const p = await (await fetch('pull/' + data.no)).json()
    if (p.start === data?.start) {
      focus = j
      await load(p, null, now)
      el('lineReview').logKey = ''
      menu(p)
      sync()
    }
  }
})
poll()
