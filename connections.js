// Desktop only. OneBot 11 account connections pane mounted inside the unified Settings dialog.
;(() => {
  const host = window.WhatHappenSettings
  const root = host?.mountAccounts({
    onActivate() {
      startPolling()
    },
    onDeactivate() {
      stopPolling()
    },
  })
  if (!root) return

  const make = (tag, text = '', cls = '') => {
    const n = document.createElement(tag)
    n.textContent = text
    n.className = cls
    return n
  }
  const btn = (label, action, cls = '') => {
    const b = make('button', label, cls)
    b.type = 'button'
    b.onclick = action
    return b
  }

  const css = make(
    'style',
    `
    #cxWrap { display: flex; flex-direction: column; gap: 14px; }
    #cxWrap [hidden] { display: none !important; }
    .cxLine { display: flex; align-items: center; gap: 10px; justify-content: space-between; flex-wrap: wrap; }
    .cxAccountBar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .cxAccountChip {
      height: auto;
      padding: 8px 12px;
      border-radius: 9px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 3px;
      text-align: left;
      max-width: 320px;
      line-height: 1.35;
    }
    .cxAccountChip small { font-size: 11.5px; color: var(--text-sub); }
    .cxAccountChip.picked { background: var(--surface-hover); border-color: var(--accent); }
    #cxNew { border-style: dashed; height: 42px; padding: 0 14px; }
    #cxNotice:not(:empty) {
      padding: 9px 12px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 8px;
      font-size: 13px;
    }
    #cxNotice.remove { color: var(--danger); border-color: var(--danger-border); background: var(--danger-bg); }
    .cxCard {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 16px 18px;
    }
    .cxCard h3 { font-size: 15px; margin: 0; font-weight: 600; }
    .cxCard p, .cxCard small, #cxLog { color: var(--text-sub); line-height: 1.6; }
    .cxCard p { font-size: 12.5px; margin: 8px 0; }
    .cxFields { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 14px 0 10px; }
    .cxCard label { font-size: 12.5px; color: var(--text-sub); display: block; }
    .cxCard input:not([type=checkbox]), .cxCard select {
      width: 100%;
      box-sizing: border-box;
      max-width: none;
      background: var(--bg);
      border: 1px solid var(--border-strong);
      border-radius: 7px;
      padding: 8px 10px;
      color: var(--text);
      font: inherit;
      font-size: 13px;
      height: 36px;
      margin-top: 5px;
    }
    .cxCard button.primary { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); font-weight: 600; }
    .cxBadge { padding: 3px 10px; background: var(--surface-hover); color: var(--text-sub); font-size: 12px; border-radius: 99px; }
    .cxBadge.ready { color: #10b994; background: rgba(16, 185, 148, 0.14); }
    .cxBadge.err { color: var(--danger); background: var(--danger-bg); }
    .cxCard .remove { color: var(--danger); }
    .cxHelp { font-size: 12px; color: var(--text-sub); margin: 6px 0; }
    .cxHelp summary { cursor: pointer; }
    .cxRoom { border: 1px solid var(--border); background: var(--bg); border-radius: 9px; padding: 10px 12px; margin-top: 10px; }
    .cxRoom button { font-size: 12px; height: 29px; padding: 0 9px; }
    .cxRoom small { display: block; overflow-wrap: anywhere; }
    .cxActions { display: flex; gap: 8px; flex-wrap: wrap; }
    #cxLog { margin-top: 9px; max-height: 150px; overflow: auto; font-size: 12px; font-variant-numeric: tabular-nums; }
    #cxLog div { padding: 4px 0; border-bottom: 1px solid var(--border); }
    @media (max-width: 760px) { .cxFields { grid-template-columns: 1fr; } }
  `,
  )
  document.head.append(css)

  root.innerHTML = `
    <div id="cxWrap">
      <div class="cxAccountBar">
        <div id="cxList" class="cxAccountBar"></div>
        <button type="button" id="cxNew">＋ 添加 OneBot</button>
      </div>
      <div id="cxNotice" role="status"></div>
      <div id="cxMain"></div>
      <section class="cxCard">
        <div class="cxLine"><strong>连接记录</strong></div>
        <div id="cxLog"></div>
      </section>
    </div>
  `

  const get = (id) => root.querySelector('#cx' + id)
  let state,
    selected,
    timer,
    revision = 0,
    busy = false,
    activePane = false
  const active = () => state?.accounts.find((a) => a.id === selected)
  const notice = (text = '', error = false) => {
    get('Notice').textContent = text
    get('Notice').className = error ? 'remove' : ''
  }

  async function api(payload) {
    const response = await fetch('connections', {
      method: 'POST',
      headers: { 'X-RaidScope': 'desktop', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await response.json()
    if (!response.ok) throw Error(data.error || '本机服务异常')
    return data
  }

  async function refresh(initial = false) {
    if (busy && !initial) return
    const turn = ++revision
    try {
      const data = await api({ op: 'status' })
      if (!activePane || turn !== revision) return
      state = data
      if (initial || !selected) select(active()?.id || state.accounts[0]?.id || 'new')
      else update()
      if (state.warning) notice(state.warning, true)
    } catch {
      if (activePane) notice('机器人连接服务暂不可用', true)
    }
  }

  async function perform(payload, message) {
    if (busy) return
    busy = true
    const turn = ++revision
    notice('处理中…')
    try {
      const data = await api({ id: selected, ...payload })
      if (!activePane || turn !== revision) return
      state = data
      if (payload.op === 'friends') {
        const choices = get('Friends')
        choices.replaceChildren(
          new Option('选择好友', ''),
          ...data.choices.map((g) => new Option(g.name + ' · ' + g.room, g.room)),
        )
        choices.hidden = false
      } else if (payload.op === 'list') {
        const choices = get('Choices')
        choices.replaceChildren(
          new Option('选择群聊', ''),
          ...data.choices.map((g) => new Option(g.name + ' · ' + g.room, g.room)),
        )
        choices.hidden = false
      } else if (payload.op === 'save' || payload.op === 'delete' || payload.op === 'enable') {
        select(data.selected || active()?.id || state.accounts[0]?.id || 'new')
      } else {
        if (payload.op === 'private') {
          get('User').value = ''
          get('Friends').value = ''
        }
        if (payload.op === 'group') {
          get('Room').value = ''
          if (get('Admins')) get('Admins').value = ''
        }
        update()
      }
      notice(message)
    } catch (e) {
      notice(e.message, true)
    } finally {
      busy = false
    }
  }

  function startPolling() {
    activePane = true
    clearInterval(timer)
    get('Main').replaceChildren()
    get('List').replaceChildren()
    notice('正在读取本机配置…')
    refresh(true)
    timer = setInterval(() => refresh(), 2500)
  }

  function stopPolling() {
    activePane = false
    clearInterval(timer)
    revision++
  }

  get('New').onclick = () => {
    if (state && !busy) select('new')
  }

  function select(id) {
    selected = id
    notice()
    const main = get('Main'),
      a = active()
    main.replaceChildren()
    const card = make('section', '', 'cxCard')
    card.innerHTML = `
      <div class="cxLine"><h3>QQ · OneBot 11</h3><span id="cxStatus" class="cxBadge"></span></div>
      <div class="cxFields">
        <label>连接备注<input id="cxName" maxlength="30" placeholder="例如 · 固定队"></label>
        <label>机器人 QQ 号<input id="cxQQ" inputmode="numeric" placeholder="填机器人的账号"></label>
        <label>WebSocket 地址<input id="cxUrl" spellcheck="false"></label>
        <label>访问密钥（Token）<input id="cxToken" type="password" autocomplete="new-password" placeholder="未设置密钥时留空"></label>
      </div>
      <label id="cxClearLabel"><input type="checkbox" id="cxClear"> 清除已保存的 Token</label>
      <div class="cxLine" style="margin-top:14px"><div class="cxActions" id="cxButtons"></div></div>
    `
    main.append(card)
    get('Name').value = a?.name || ''
    get('QQ').value = a?.qq || ''
    get('QQ').disabled = !!a
    get('Url').value = a?.url || 'ws://127.0.0.1:7998/'
    get('ClearLabel').style.display = a?.hasToken ? '' : 'none'
    if (a?.hasToken) get('Token').placeholder = '已加密保存，不修改可留空'
    get('Buttons').append(
      btn(
        '保存并连接',
        () =>
          perform(
            {
              op: 'save',
              id: a?.id,
              name: get('Name').value,
              qq: get('QQ').value.trim(),
              url: get('Url').value.trim(),
              token: get('Token').value,
              clear: get('Clear').checked,
              enabled: true,
            },
            '已保存，正在连接并核对机器人账号',
          ),
        'primary',
      ),
    )
    if (a) {
      get('Buttons').append(
        btn(
          a.enabled ? '停用' : '启用',
          () => perform({ op: 'enable', enabled: !a.enabled }, a.enabled ? '已停用' : '正在连接'),
        ),
      )
      get('Buttons').append(
        btn(
          '删除连接',
          () => {
            if (confirm('移除这个账号和它的全部群聊和私聊授权？')) perform({ op: 'delete' }, '已删除连接')
          },
          'remove',
        ),
      )

      const groups = make('section', '', 'cxCard')
      groups.style.marginTop = '14px'
      groups.innerHTML = `
        <div class="cxLine"><strong>群白名单</strong></div>
        <div id="cxRooms"></div><select id="cxChoices" hidden></select>
        <div class="cxFields">
          <label>群号<input id="cxRoom" placeholder="输入群号" inputmode="numeric"></label>
          <label>限定管理员 QQ（可选）<input id="cxAdmins" placeholder="留空允许群主和管理员"></label>
        </div>
        <div class="cxActions" id="cxGroupButtons"></div>
      `
      main.append(groups)
      get('GroupButtons').append(
        btn(
          '保存群授权',
          () => {
            const room = get('Room').value.trim()
            const admins = get('Admins')?.value.split(/[,，、\s]+/).filter(Boolean) || []
            if (!/^[1-9]\d{4,11}$/.test(room)) return notice('请检查群号', true)
            if (
              !confirm(
                '确认授权群 ' +
                  room +
                  ' 的' +
                  (admins.length ? '指定管理员及群主（仅名单内）' : '群主和管理员') +
                  ' 调用本机复盘？' +
                  (active()?.watches.some((w) => w.room === room) ? ' 修改授权会结束该群的监听。' : ''),
              )
            )
              return
            perform({ op: 'group', room, admins }, '已保存群授权')
          },
          'primary',
        ),
      )
      get('GroupButtons').append(
        btn('获取群列表', () => perform({ op: 'list' }, '请选择群聊，确认后再保存授权')),
      )
      const fillAdmins = () => {
        const choices = active()?.groups
        get('Admins').value = choices?.find((g) => g.room === get('Room').value.trim())?.admins.join(',') || ''
      }
      get('Room').oninput = fillAdmins
      get('Choices').onchange = () => {
        get('Room').value = get('Choices').value
        fillAdmins()
      }

      const dm = make('section', '', 'cxCard')
      dm.style.marginTop = '14px'
      dm.innerHTML = `
        <div class="cxLine"><strong>私聊白名单</strong></div>
        <div id="cxUsers"></div><select id="cxFriends" hidden></select>
        <div class="cxFields">
          <label>个人 QQ 号<input id="cxUser" inputmode="numeric" placeholder="输入好友 QQ 号"></label>
          <div class="cxActions" style="align-items:end" id="cxUserButtons"></div>
        </div>
      `
      main.append(dm)
      get('Friends').onchange = () => {
        get('User').value = get('Friends').value
      }
      get('UserButtons').append(
        btn(
          '添加私聊',
          () => {
            const room = get('User').value.trim()
            if (!/^[1-9]\d{4,11}$/.test(room)) return notice('请检查个人 QQ 号', true)
            if (confirm('允许 QQ ' + room + ' 私聊查询和监听本机战斗、获取复盘文件？'))
              perform({ op: 'private', room }, '已保存私聊授权')
          },
          'primary',
        ),
        btn('获取好友列表', () => perform({ op: 'friends' }, '请选择好友，确认后再添加')),
      )
    }
    update()
  }

  function update() {
    const a = active()
    const list = get('List')
    list.replaceChildren()
    for (const v of state.accounts) {
      const chip = btn(
        '',
        () => {
          if (!busy && v.id !== selected) select(v.id)
        },
        'cxAccountChip' + (v.id === selected ? ' picked' : ''),
      )
      chip.append(
        make('strong', v.name),
        make('small', v.qq + ' · ' + v.status + ' · ' + v.groups.length + '群/' + v.privateUsers.length + '私聊'),
      )
      list.append(chip)
    }
    const st = get('Status')
    if (st) {
      st.textContent = a?.status || '待配置'
      const isErr = a && a.enabled && !a.ready && a.status !== '连接中'
      st.className = 'cxBadge' + (a?.ready ? ' ready' : isErr ? ' err' : '')
    }
    const log = get('Log')
    log.replaceChildren(
      ...state.logs
        .filter((v) => v.id === selected)
        .map((v) => make('div', new Date(v.time).toLocaleTimeString() + '　' + (v.room ? v.room + '　' : '') + v.message)),
    )
    if (!log.childNodes.length) log.textContent = '暂无记录'
    if (!get('Rooms')) return

    const test = (g, kind) =>
      btn('测试发送', () => {
        if (confirm('使用机器人 ' + a.qq + ' 向' + (kind === 'private' ? ' QQ ' : '群 ') + g.room + ' 真实发送一条测试文本？'))
          perform({ op: 'test', room: g.room, kind, confirm: g.room }, '已发送测试文本')
      })

    if (a) {
      const users = get('Users')
      users.replaceChildren()
      for (const g of a.privateUsers) {
        const row = make('div', '', 'cxRoom cxLine'),
          left = make('div', g.room),
          actions = make('div', '', 'cxActions')
        const w = a?.watches.find((v) => v.room === 'private:' + g.room)
        if (w) {
          left.append(
            make(
              'small',
              (w.source === 'local' ? '本地 ACT' : 'FFLogs') + ' · 剩余 ' + Math.ceil((w.end - Date.now()) / 60000) + ' 分钟',
            ),
          )
          actions.append(btn('停止监听', () => perform({ op: 'stop', room: g.room, kind: 'private' }, '已停止')))
        }
        if (a.ready) actions.append(test(g, 'private'))
        actions.append(
          btn(
            '移除',
            () => {
              if (confirm('撤销 QQ ' + g.room + ' 的私聊复盘授权？')) perform({ op: 'removePrivate', room: g.room }, '已撤销私聊授权')
            },
            'remove',
          ),
        )
        row.append(left, actions)
        users.append(row)
      }
      if (!users.childNodes.length) users.append(make('p', '尚未授权好友，所有私聊指令均关闭。'))
    }

    const rows = get('Rooms')
    rows.replaceChildren()
    for (const g of a?.groups || []) {
      const row = make('div', '', 'cxRoom cxLine'),
        left = make('div', g.room),
        actions = make('div', '', 'cxActions')
      const w = a?.watches.find((v) => v.room === g.room)
      left.append(make('small', g.admins?.length ? '仅限 ' + g.admins.join('、') : '群主及管理员'))
      if (w) {
        left.append(
          make(
            'small',
            (w.source === 'local' ? '本地 ACT' : 'FFLogs') + ' · 剩余 ' + Math.ceil((w.end - Date.now()) / 60000) + ' 分钟',
          ),
        )
        actions.append(btn('停止监听', () => perform({ op: 'stop', room: g.room }, '已停止')))
      }
      actions.append(
        btn('权限', () => {
          get('Room').value = g.room
          get('Admins').value = g.admins.join(',')
          get('Admins').focus()
        }),
      )
      if (a.ready) actions.append(test(g, 'group'))
      actions.append(
        btn(
          '移除',
          () => {
            if (confirm('取消群 ' + g.room + ' 的复盘授权？')) perform({ op: 'removeGroup', room: g.room }, '已移除授权')
          },
          'remove',
        ),
      )
      row.append(left, actions)
      rows.append(row)
    }
    if (!rows.childNodes.length) rows.append(make('p', '暂无授权群，所有群消息均会被拦截。'))
  }
})()
