// Desktop only. Unified settings dialog, directory pickers, theme/language, and first-run guide.
;(() => {
  const make = (tag, text = '', cls = '') => {
    const n = document.createElement(tag)
    if (text) n.textContent = text
    if (cls) n.className = cls
    return n
  }

  const entry = make('button', '设置')
  entry.type = 'button'
  entry.id = 'settings'
  entry.title = '打开设置'
  document.querySelector('.topbar')?.append(entry)

  const css = make(
    'style',
    `
    #settingsDialog {
      color: var(--text);
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: 14px;
      padding: 0;
      width: min(960px, 94vw);
      height: min(680px, 88vh);
      max-height: 90vh;
      box-shadow: var(--shadow);
      overflow: hidden;
    }
    #settingsDialog[open] {
      display: flex;
    }
    #settingsDialog::backdrop {
      background: rgba(0, 0, 0, 0.62);
      backdrop-filter: blur(3px);
    }
    #settingsDialog [hidden] {
      display: none !important;
    }
    .st-shell {
      display: grid;
      grid-template-columns: 208px minmax(0, 1fr);
      width: 100%;
      height: 100%;
    }
    .st-nav {
      background: var(--bg);
      border-right: 1px solid var(--border);
      padding: 16px 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .st-brand {
      padding: 4px 10px 12px;
      margin-bottom: 4px;
      border-bottom: 1px solid var(--border);
    }
    .st-brand strong {
      display: block;
      font-size: 15px;
      letter-spacing: 0.01em;
    }
    .st-tab {
      width: 100%;
      height: 38px;
      padding: 0 11px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-sub);
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: 10px;
      font-size: 13.5px;
      font-weight: 500;
      text-align: left;
    }
    .st-tab:hover {
      background: var(--surface-hover);
      border-color: transparent;
      color: var(--text);
    }
    .st-tab.active {
      background: var(--surface-hover);
      border-color: var(--border-strong);
      color: var(--text);
      font-weight: 600;
    }
    .st-tab svg {
      flex: none;
      opacity: 0.85;
    }
    .st-tab-dot {
      margin-left: auto;
      font-size: 11px;
      padding: 2px 6px;
      border-radius: 99px;
      background: var(--surface);
      color: var(--text-sub);
      border: 1px solid var(--border);
    }
    .st-tab-dot.warn {
      color: var(--warn);
      border-color: rgba(251, 191, 36, 0.35);
      background: rgba(251, 191, 36, 0.1);
    }
    .st-tab-dot.err {
      color: var(--danger);
      border-color: var(--danger-border);
      background: var(--danger-bg);
    }
    .st-tab-dot.ok {
      color: #10b994;
      border-color: rgba(16, 185, 148, 0.35);
      background: rgba(16, 185, 148, 0.12);
    }
    .st-nav-foot {
      margin-top: auto;
      padding: 10px;
      border-radius: 9px;
      background: var(--surface);
      border: 1px solid var(--border);
      font-size: 12px;
      color: var(--text-sub);
      line-height: 1.5;
    }
    .st-nav-foot strong {
      display: block;
      color: var(--text);
      margin-bottom: 3px;
    }
    .st-body {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
      background: var(--surface);
    }
    .st-head {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 24px;
      border-bottom: 1px solid var(--border);
    }
    .st-head h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
    }
    .st-content {
      flex: 1;
      overflow-y: auto;
      padding: 18px 24px 24px;
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }
    .st-guide {
      margin-bottom: 18px;
      padding: 14px 16px;
      border-radius: 11px;
      background: var(--surface-2);
      border: 1px solid var(--border-strong);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .st-guide-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .st-guide-badge {
      font-size: 11.5px;
      font-weight: 600;
      padding: 3px 9px;
      border-radius: 99px;
      background: var(--accent);
      color: var(--accent-fg);
    }
    .st-guide p {
      margin: 0;
      font-size: 13px;
      color: var(--text-sub);
      line-height: 1.6;
    }
    .st-guide-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .st-card {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .st-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
      flex-wrap: wrap;
    }
    .st-card-head strong {
      font-size: 14.5px;
      font-weight: 600;
      color: var(--text);
    }
    .st-card-title {
      display: inline-flex;
      align-items: center;
      gap: 7px;
    }
    .st-req {
      font-size: 11px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 99px;
      color: var(--danger);
      background: var(--danger-bg);
      border: 1px solid var(--danger-border);
    }
    .st-card.need-attention {
      border-color: var(--danger);
      box-shadow: 0 0 0 1px var(--danger-border);
    }
    .st-pill {
      font-size: 12px;
      padding: 2px 9px;
      border-radius: 99px;
      background: var(--surface-hover);
      color: var(--text-sub);
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .st-pill.ok {
      color: #10b994;
      background: rgba(16, 185, 148, 0.14);
    }
    .st-pill.warn {
      color: var(--warn);
      background: rgba(251, 191, 36, 0.14);
    }
    .st-pill.err {
      color: var(--danger);
      background: var(--danger-bg);
    }
    .st-desc {
      margin: 0 0 12px;
      font-size: 12.5px;
      color: var(--text-sub);
      line-height: 1.55;
    }
    .st-path-row {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .st-path-row input {
      flex: 1;
      min-width: 0;
      height: 36px;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border-strong);
      border-radius: 7px;
      padding: 0 10px;
      font: inherit;
      font-size: 13px;
    }
    .st-path-row button {
      flex: none;
      height: 36px;
      padding: 0 13px;
    }
    .st-msg {
      margin-top: 6px;
      font-size: 12.5px;
      color: var(--text-sub);
      overflow-wrap: anywhere;
    }
    .st-msg:empty {
      display: none;
    }
    .st-msg.ok {
      color: #10b994;
    }
    .st-msg.err {
      color: var(--danger);
    }
    .st-themes {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 176px));
      gap: 14px;
      margin-top: 4px;
    }
    .st-theme-card {
      height: auto;
      padding: 10px;
      border-radius: 11px;
      background: var(--bg);
      border: 2px solid var(--border);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      cursor: pointer;
    }
    .st-theme-card:hover {
      border-color: var(--border-strong);
      background: var(--surface-hover);
    }
    .st-theme-card.active {
      border-color: var(--accent);
    }
    .st-theme-preview {
      width: 100%;
      height: 82px;
      border-radius: 7px;
      border: 1px solid rgba(128, 128, 128, 0.25);
      padding: 8px;
      display: grid;
      grid-template-columns: 36px 1fr;
      gap: 6px;
      overflow: hidden;
    }
    .st-theme-preview.light {
      background: #f4f4f5;
    }
    .st-theme-preview.light .p-side {
      background: #ffffff;
      border-radius: 4px;
      border: 1px solid #e4e4e7;
    }
    .st-theme-preview.light .p-main {
      background: #ffffff;
      border-radius: 4px;
      border: 1px solid #e4e4e7;
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .st-theme-preview.light .p-bar {
      height: 7px;
      border-radius: 3px;
      background: #d4d4d8;
      width: 72%;
    }
    .st-theme-preview.light .p-bar.short {
      width: 45%;
      background: #09090b;
    }
    .st-theme-preview.dark {
      background: #09090b;
    }
    .st-theme-preview.dark .p-side {
      background: #111113;
      border-radius: 4px;
      border: 1px solid #26262a;
    }
    .st-theme-preview.dark .p-main {
      background: #18181b;
      border-radius: 4px;
      border: 1px solid #26262a;
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .st-theme-preview.dark .p-bar {
      height: 7px;
      border-radius: 3px;
      background: #3f3f46;
      width: 72%;
    }
    .st-theme-preview.dark .p-bar.short {
      width: 45%;
      background: #fafafa;
    }
    .st-theme-label {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
    }
    .st-row-setting {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .st-row-setting select {
      min-width: 200px;
      height: 36px;
      background: var(--bg);
      border: 1px solid var(--border-strong);
    }
    #exportToast {
      position: fixed;
      right: 20px;
      bottom: 20px;
      z-index: 80;
      display: none;
      align-items: center;
      gap: 10px;
      max-width: min(480px, 92vw);
      padding: 11px 14px;
      border-radius: 10px;
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border-strong);
      box-shadow: var(--shadow);
      font-size: 13px;
    }
    #exportToast.open {
      display: flex;
    }
    #exportToast.err {
      border-color: var(--danger-border);
      color: var(--danger);
    }
    #exportToast .toast-text {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    #exportToast button {
      height: 28px;
      padding: 0 10px;
      font-size: 12px;
      flex: none;
    }
    @media (max-width: 760px) {
      .st-shell {
        grid-template-columns: 1fr;
        grid-template-rows: auto 1fr;
      }
      .st-nav {
        flex-direction: row;
        overflow-x: auto;
        border-right: none;
        border-bottom: 1px solid var(--border);
        padding: 10px;
      }
      .st-brand,
      .st-nav-foot {
        display: none;
      }
      .st-tab {
        width: auto;
        white-space: nowrap;
      }
    }
  `,
  )
  document.head.append(css)

  const dialog = make('dialog')
  dialog.id = 'settingsDialog'
  dialog.setAttribute('aria-label', '设置')
  dialog.innerHTML = `
    <div class="st-shell">
      <aside class="st-nav" role="tablist" aria-label="设置分类">
        <div class="st-brand">
          <strong>设置</strong>
        </div>
        <button type="button" class="st-tab active" data-tab="dirs" role="tab" aria-selected="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
          <span>文件目录</span>
          <span class="st-tab-dot" id="stDirDot" hidden></span>
        </button>
        <button type="button" class="st-tab" data-tab="style" role="tab" aria-selected="false">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 8h7"/><path d="M12 14h6"/></svg>
          <span>界面样式</span>
        </button>
        <button type="button" class="st-tab" data-tab="accounts" role="tab" aria-selected="false">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          <span>账号连接</span>
          <span class="st-tab-dot" id="stAccDot" hidden></span>
        </button>
        <button type="button" class="st-tab" data-tab="plugins" role="tab" aria-selected="false">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 17h7m-3.5-3.5v7"/></svg>
          <span>副本插件</span>
        </button>
        <button type="button" class="st-tab" data-tab="updates" role="tab" aria-selected="false">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6M21 13a9 9 0 0 1-16 5l-2-3m0 6v-6h6"/></svg>
          <span>检查更新</span><span class="st-tab-dot warn" id="stUpdateDot" hidden></span>
        </button>
      </aside>
      <div class="st-body">
        <header class="st-head">
          <h2 id="stTitle">文件目录</h2>
          <button type="button" id="stClose">关闭</button>
        </header>
        <div class="st-content">
          <div class="st-guide" id="stGuide" hidden>
            <div class="st-guide-top">
              <span class="st-guide-badge" id="stGuideBadge">引导 · 第 1 / 3 步</span>
            </div>
            <p id="stGuideText"></p>
            <div class="st-guide-actions" id="stGuideActions"></div>
          </div>

          <section id="stPaneDirs">
            <div class="st-card">
              <div class="st-card-head">
                <strong>游戏安装目录</strong>
                <span class="st-pill" id="stGameBadge">待配置</span>
              </div>
              <div class="st-path-row">
                <input id="stGameInput" type="text" spellcheck="false" autocomplete="off" placeholder="最终幻想XIV\\game" />
                <button type="button" id="stGamePick">选择</button>
              </div>
              <div class="st-msg" id="stGameMsg" role="status"></div>
            </div>

            <div class="st-card" id="stLogCard">
              <div class="st-card-head">
                <span class="st-card-title"><strong>ACT 日志目录</strong><span class="st-req">必填</span></span>
                <span class="st-pill" id="stLogBadge">未配置</span>
              </div>
              <div class="st-path-row">
                <input id="stLogInput" type="text" spellcheck="false" autocomplete="off" placeholder="FFXIVLogs" />
                <button type="button" id="stLogPick">选择</button>
              </div>
              <div class="st-msg" id="stLogMsg" role="status"></div>
            </div>

            <div class="st-card">
              <div class="st-card-head">
                <strong>导出目录</strong>
                <span class="st-pill" id="stExportBadge">默认：文档</span>
              </div>
              <div class="st-path-row">
                <input id="stExportInput" type="text" spellcheck="false" autocomplete="off" placeholder="导出文件夹路径" />
                <button type="button" id="stExportPick">选择</button>
              </div>
              <div class="st-msg" id="stExportMsg" role="status"></div>
            </div>

            <div class="st-card">
              <div class="st-card-head">
                <strong>缓存目录</strong>
                <span class="st-pill" id="stCacheBadge">默认：renders</span>
              </div>
              <div class="st-path-row">
                <input id="stCacheInput" type="text" spellcheck="false" autocomplete="off" placeholder="缓存文件夹路径" />
                <button type="button" id="stCachePick">选择</button>
              </div>
              <div class="st-msg" id="stCacheMsg" role="status"></div>
            </div>
          </section>

          <section id="stPaneStyle" hidden>
            <div class="st-card">
              <div class="st-card-head">
                <strong>外观主题</strong>
              </div>
              <div class="st-themes">
                <button type="button" class="st-theme-card" id="stThemeLight" data-theme-choice="light">
                  <div class="st-theme-preview light" aria-hidden="true">
                    <div class="p-side"></div>
                    <div class="p-main"><div class="p-bar short"></div><div class="p-bar"></div><div class="p-bar"></div></div>
                  </div>
                  <span class="st-theme-label">浅色模式</span>
                </button>
                <button type="button" class="st-theme-card" id="stThemeDark" data-theme-choice="dark">
                  <div class="st-theme-preview dark" aria-hidden="true">
                    <div class="p-side"></div>
                    <div class="p-main"><div class="p-bar short"></div><div class="p-bar"></div><div class="p-bar"></div></div>
                  </div>
                  <span class="st-theme-label">深色模式</span>
                </button>
              </div>
            </div>

            <div class="st-card">
              <div class="st-row-setting">
                <strong style="font-size:14.5px">界面语言</strong>
                <select id="stLanguage" aria-label="界面语言">
                  <option value="zh-CN" selected>简体中文</option>
                  <option value="en" disabled>English</option>
                  <option value="ja" disabled>日本語</option>
                </select>
              </div>
            </div>

            <div class="st-card">
              <div class="st-row-setting">
                <strong style="font-size:14.5px">关闭主窗口时</strong>
                <select id="stCloseBehavior" aria-label="关闭主窗口时">
                  <option value="ask">每次询问</option>
                  <option value="tray">最小化到托盘</option>
                  <option value="exit">关闭程序</option>
                </select>
              </div>
            </div>
          </section>

          <section id="stPanePlugins" hidden></section>
          <section id="stPaneUpdates" hidden></section>
          <section id="stPaneAccounts" hidden>
            <div class="st-card">
              <div class="st-row-setting">
                <span class="st-card-title">
                  <strong style="font-size:14.5px">FFLogs</strong>
                  <span class="st-pill" id="stFflogsBadge">未登录</span>
                </span>
                <button type="button" id="stFflogsBtn" class="on">登录 FFLogs</button>
              </div>
              <div class="st-msg" id="stFflogsMsg" role="status"></div>
            </div>
            <div id="stAccountsMount"></div>
          </section>
        </div>
      </div>
    </div>
  `
  document.body.append(dialog)

  const toast = make('div')
  toast.id = 'exportToast'
  toast.setAttribute('role', 'status')
  document.body.append(toast)

  const $ = (id) => dialog.querySelector('#' + id)
  const TABS = ['dirs', 'style', 'accounts']
  const TITLES = { updates:'检查更新', plugins:'副本插件', dirs: '文件目录', style: '界面样式', accounts: '账号连接' }
  const GUIDE_COPY = {
    dirs: '配置本地目录，ACT 日志目录为必填项。',
    style: '选择外观主题与关闭行为。',
    accounts: '配置外部社交平台账号（可选）。',
  }

  let currentTab = 'dirs'
  let guided = false
  let firstManifestHandled = false
  let latestManifest = null
  let accountsHooks = null
  let toastTimer = null
  let pickingFolder = false
  const dirtyInputs = new Set()

  const hasValidLogDir = () => {
    const dir = latestManifest?.directory
    return Boolean(dir?.path && !dir?.error)
  }

  function blockMissingLog() {
    switchTab('dirs', true)
    $('stLogCard').classList.add('need-attention')
    setMsg('stLogMsg', 'ACT 日志目录为必填项，请先选择或输入有效文件夹后再继续或跳过。', 'err')
    $('stLogInput').focus()
  }

  async function postJson(route, payload = {}) {
    const res = await fetch(route, {
      method: 'POST',
      headers: { 'X-RaidScope': 'desktop', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const text = await res.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      data = { error: text }
    }
    if (!res.ok) throw Error(data?.error || text || '请求失败')
    return data
  }

  function showToast(message, opt = {}) {
    clearTimeout(toastTimer)
    toast.className = 'open' + (opt.error ? ' err' : '')
    toast.replaceChildren()
    const span = make('span', message, 'toast-text')
    toast.append(span)
    if (opt.openPath) {
      const btn = make('button', '打开目录')
      btn.type = 'button'
      btn.onclick = () => {
        postJson('open-folder', { path: opt.openPath }).catch(() => {})
      }
      toast.append(btn)
    }
    const closeBtn = make('button', '×')
    closeBtn.type = 'button'
    closeBtn.title = '关闭提示'
    closeBtn.onclick = () => toast.classList.remove('open')
    toast.append(closeBtn)
    toastTimer = setTimeout(() => toast.classList.remove('open'), opt.duration || 5000)
  }

  function setMsg(id, text, cls = '') {
    const node = $(id)
    if (!node) return
    node.textContent = text || ''
    node.className = 'st-msg' + (cls ? ' ' + cls : '')
  }

  function updateThemeCards(mode) {
    const current = mode || document.documentElement.dataset.theme || 'dark'
    $('stThemeLight').classList.toggle('active', current === 'light')
    $('stThemeDark').classList.toggle('active', current !== 'light')
  }

  function renderGuide() {
    $('stGuide').hidden = !guided
    if (!guided) return
    const idx = TABS.indexOf(currentTab)
    const stepText = '第 ' + (idx + 1) + ' / ' + TABS.length + ' 步'
    const logOk = hasValidLogDir()
    $('stGuideBadge').textContent = '引导 · ' + stepText
    $('stGuideText').textContent = GUIDE_COPY[currentTab]
    const actions = $('stGuideActions')
    actions.replaceChildren()
    if (idx > 0) {
      const prev = make('button', '上一步')
      prev.type = 'button'
      prev.onclick = () => switchTab(TABS[idx - 1])
      actions.append(prev)
    }
    if (idx < TABS.length - 1) {
      const next = make('button', '下一步：' + TITLES[TABS[idx + 1]], 'on')
      next.type = 'button'
      next.id = 'stGuideNext'
      next.disabled = currentTab === 'dirs' && !logOk
      next.onclick = () => {
        if (currentTab === 'dirs' && !hasValidLogDir()) return blockMissingLog()
        switchTab(TABS[idx + 1])
      }
      actions.append(next)
      const skip = make('button', '跳过此步')
      skip.type = 'button'
      skip.id = 'stGuideSkip'
      skip.disabled = currentTab === 'dirs' && !logOk
      skip.title =
        currentTab === 'dirs' && !logOk
          ? '请先配置有效的 ACT 日志目录后再跳过'
          : '跳过当前步骤并进入下一步'
      skip.onclick = () => {
        if (currentTab === 'dirs' && !hasValidLogDir()) return blockMissingLog()
        switchTab(TABS[idx + 1])
      }
      actions.append(skip)
    } else {
      const done = make('button', '完成设置', 'on')
      done.type = 'button'
      done.id = 'stGuideDone'
      done.onclick = () => finishGuide()
      actions.append(done)
      const skip = make('button', '跳过此步')
      skip.type = 'button'
      skip.id = 'stGuideSkip'
      skip.onclick = () => finishGuide()
      actions.append(skip)
    }
  }

  function switchTab(tab, force = false) {
    dialog.querySelector('[data-tab="plugins"]').style.display = guided ? 'none' : ''
    dialog.querySelector('[data-tab="updates"]').style.display = guided ? 'none' : ''
    if (!TABS.includes(tab) && (!['plugins','updates'].includes(tab) || guided)) return
    $('stPaneUpdates').hidden = tab !== 'updates'
    if (tab === 'updates') $('stPaneUpdates').dispatchEvent(new Event('activate'))
    $('stPanePlugins').hidden = tab !== 'plugins'
    if (tab === 'plugins') $('stPanePlugins').dispatchEvent(new Event('activate'))
    if (!force && guided && tab !== 'dirs' && !hasValidLogDir()) {
      blockMissingLog()
      return
    }
    currentTab = tab
    $('stTitle').textContent = TITLES[tab]
    for (const btn of dialog.querySelectorAll('.st-tab')) {
      const active = btn.dataset.tab === tab
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-selected', String(active))
    }
    $('stPaneDirs').hidden = tab !== 'dirs'
    $('stPaneStyle').hidden = tab !== 'style'
    $('stPaneAccounts').hidden = tab !== 'accounts'
    renderGuide()
    if (dialog.open) {
      if (tab === 'accounts') accountsHooks?.onActivate?.()
      else accountsHooks?.onDeactivate?.()
    }
  }

  async function markInitialized() {
    if (latestManifest?.settings) latestManifest.settings.initialized = true
    try {
      await postJson('settings', { initialized: true })
    } catch {}
  }

  async function finishGuide() {
    if (!hasValidLogDir()) {
      blockMissingLog()
      return
    }
    guided = false
    renderGuide()
    await markInitialized()
    if (dialog.open) dialog.close()
  }

  function openSettings(opts = {}) {
    guided = !!opts.guided
    dirtyInputs.clear()
    for (const id of ['stGameMsg', 'stLogMsg', 'stExportMsg', 'stCacheMsg']) setMsg(id, '')
    syncFromManifest(latestManifest, true)
    switchTab(opts.tab || 'dirs')
    if (!dialog.open) dialog.showModal()
    if (currentTab === 'accounts') accountsHooks?.onActivate?.()
  }

  function syncFromManifest(m, force = false) {
    if (!m) return
    latestManifest = m
    const game = m.game || {}
    const dir = m.directory || {}
    const st = m.settings || {}
    const conn = m.connectors || { connected: 0, failed: 0 }

    if (force || !dirtyInputs.has('stGameInput')) $('stGameInput').value = game.path || ''
    $('stGameInput').disabled = !!game.locked
    $('stGamePick').disabled = !!game.locked || pickingFolder
    const gameBadge = $('stGameBadge')
    gameBadge.textContent = game.ready ? '图标已就绪' : game.path ? game.message || '未就绪' : '未配置'
    gameBadge.className = 'st-pill ' + (game.ready ? 'ok' : game.path ? 'warn' : '')

    if (force || !dirtyInputs.has('stLogInput')) $('stLogInput').value = dir.path || ''
    $('stLogInput').disabled = !!dir.locked
    $('stLogPick').disabled = !!dir.locked || pickingFolder
    const logBadge = $('stLogBadge')
    if (!dir.path) {
      logBadge.textContent = '未配置'
      logBadge.className = 'st-pill warn'
    } else if (dir.error) {
      logBadge.textContent = '目录不可用'
      logBadge.className = 'st-pill err'
    } else {
      logBadge.textContent = dir.file ? '监听中 · ' + dir.file : '监听中 · 等待日志'
      logBadge.className = 'st-pill ok'
      $('stLogCard').classList.remove('need-attention')
    }

    if (force || !dirtyInputs.has('stExportInput')) $('stExportInput').value = st.exportDir || ''
    $('stExportBadge').textContent =
      st.exportDir && st.defaultExportDir && st.exportDir === st.defaultExportDir ? '默认：文档' : '已自定义'

    if (force || !dirtyInputs.has('stCacheInput')) $('stCacheInput').value = st.cacheDir || ''
    $('stCacheBadge').textContent =
      st.cacheDir && st.defaultCacheDir && st.cacheDir === st.defaultCacheDir ? '默认：renders' : '已自定义'

    if (st.closeBehavior && document.activeElement !== $('stCloseBehavior')) {
      $('stCloseBehavior').value = st.closeBehavior
    }

    const ff = m.fflogs || { loggedIn: false, mode: 'none', user: '' }
    const ffBadge = $('stFflogsBadge')
    const ffBtn = $('stFflogsBtn')
    if (ff.loggedIn) {
      ffBadge.textContent = ff.mode === 'oauth' ? '已登录 · ' + ff.user : '已配置密钥'
      ffBadge.className = 'st-pill ok'
      ffBtn.textContent = ff.mode === 'oauth' ? '退出登录' : '改用网页登录'
      ffBtn.className = ff.mode === 'oauth' ? '' : 'on'
      if (ff.mode === 'oauth' && $('stFflogsMsg').textContent.includes('授权')) setMsg('stFflogsMsg', '')
    } else {
      ffBadge.textContent = ff.pending ? '等待授权…' : '未登录'
      ffBadge.className = 'st-pill'
      ffBtn.textContent = '登录 FFLogs'
      ffBtn.className = 'on'
    }

    const dirDot = $('stDirDot')
    if (!dir.path || dir.error) {
      dirDot.textContent = '必填'
      dirDot.className = 'st-tab-dot err'
      dirDot.hidden = false
    } else {
      dirDot.hidden = true
    }

    const accDot = $('stAccDot')
    if (conn.failed > 0) {
      accDot.textContent = '失败 ' + conn.failed
      accDot.className = 'st-tab-dot err'
      accDot.hidden = false
    } else if (conn.connected > 0) {
      accDot.textContent = String(conn.connected)
      accDot.className = 'st-tab-dot ok'
      accDot.hidden = false
    } else {
      accDot.hidden = true
    }

    updateThemeCards(document.documentElement.dataset.theme || st.theme || 'dark')
    if (guided) renderGuide()

    if (!firstManifestHandled) {
      firstManifestHandled = true
      if (st.theme && typeof applyTheme === 'function') {
        try {
          if (!localStorage.getItem('raidscope-theme')) applyTheme(st.theme)
        } catch {
          applyTheme(st.theme)
        }
        updateThemeCards(document.documentElement.dataset.theme)
      }
      if (st.initialized === false) {
        openSettings({ guided: true, tab: 'dirs' })
      }
    }
  }

  async function saveGameDir(rawPath) {
    setMsg('stGameMsg', '正在读取图标…')
    $('stGamePick').disabled = true
    try {
      const game = await postJson('game', { auto: false, directory: rawPath })
      dirtyInputs.delete('stGameInput')
      $('stGameInput').value = game.path || rawPath
      if (latestManifest) latestManifest.game = game
      syncFromManifest(latestManifest)
      setMsg('stGameMsg', '已定位到 ' + game.path, 'ok')
      window.WhatHappenRefreshFight?.()
    } catch (e) {
      setMsg('stGameMsg', e.message, 'err')
    } finally {
      $('stGamePick').disabled = !!latestManifest?.game?.locked || pickingFolder
    }
  }

  async function saveLogDir(rawPath) {
    setMsg('stLogMsg', '正在校验…')
    $('stLogPick').disabled = true
    try {
      const res = await postJson('directory', { directory: rawPath })
      dirtyInputs.delete('stLogInput')
      $('stLogInput').value = res.path || rawPath
      if (latestManifest?.directory) {
        latestManifest.directory.path = res.path || rawPath
        latestManifest.directory.error = ''
      }
      $('stLogCard').classList.remove('need-attention')
      syncFromManifest(latestManifest)
      setMsg('stLogMsg', '已生效：' + (res.path || rawPath), 'ok')
      window.WhatHappenRefreshFight?.()
    } catch (e) {
      setMsg('stLogMsg', e.message, 'err')
    } finally {
      $('stLogPick').disabled = !!latestManifest?.directory?.locked || pickingFolder
    }
  }

  async function saveAppDir(field, inputId, msgId, label, pickBtnId) {
    $(pickBtnId).disabled = true
    try {
      const next = await postJson('settings', { [field]: $(inputId).value })
      dirtyInputs.delete(inputId)
      $(inputId).value = next[field]
      if (latestManifest) latestManifest.settings = next
      syncFromManifest(latestManifest)
      setMsg(msgId, '已生效：' + next[field], 'ok')
    } catch (e) {
      setMsg(msgId, e.message, 'err')
    } finally {
      $(pickBtnId).disabled = pickingFolder
    }
  }

  function setPickButtonsDisabled(disabled) {
    pickingFolder = disabled
    $('stGamePick').disabled = disabled || !!latestManifest?.game?.locked
    $('stLogPick').disabled = disabled || !!latestManifest?.directory?.locked
    $('stExportPick').disabled = disabled
    $('stCachePick').disabled = disabled
  }

  async function pickAndApply(inputId, msgId, title, onSelected) {
    if (pickingFolder) return
    setPickButtonsDisabled(true)
    setMsg(msgId, '')
    try {
      const res = await postJson('pick-folder', { initialDir: $(inputId).value.trim(), title })
      if (!res.path) return
      $(inputId).value = res.path
      dirtyInputs.delete(inputId)
      await onSelected(res.path)
    } catch (e) {
      setMsg(msgId, e.message, 'err')
    } finally {
      setPickButtonsDisabled(false)
    }
  }

  const bindManualDir = (inputId, commit) => {
    const input = $(inputId)
    input.addEventListener('input', () => dirtyInputs.add(inputId))
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        void commit()
      }
    })
    input.addEventListener('blur', () => {
      if (dirtyInputs.has(inputId)) void commit()
    })
  }
  bindManualDir('stGameInput', () => saveGameDir($('stGameInput').value))
  bindManualDir('stLogInput', () => saveLogDir($('stLogInput').value))
  bindManualDir('stExportInput', () =>
    saveAppDir('exportDir', 'stExportInput', 'stExportMsg', '导出目录', 'stExportPick'),
  )
  bindManualDir('stCacheInput', () =>
    saveAppDir('cacheDir', 'stCacheInput', 'stCacheMsg', '缓存目录', 'stCachePick'),
  )

  $('stGamePick').onclick = () =>
    pickAndApply('stGameInput', 'stGameMsg', '选择最终幻想XIV安装目录', saveGameDir)
  $('stLogPick').onclick = () =>
    pickAndApply('stLogInput', 'stLogMsg', '选择 ACT 日志目录', saveLogDir)
  $('stExportPick').onclick = () =>
    pickAndApply('stExportInput', 'stExportMsg', '选择导出目录', () =>
      saveAppDir('exportDir', 'stExportInput', 'stExportMsg', '导出目录', 'stExportPick'),
    )
  $('stCachePick').onclick = () =>
    pickAndApply('stCacheInput', 'stCacheMsg', '选择缓存目录', () =>
      saveAppDir('cacheDir', 'stCacheInput', 'stCacheMsg', '缓存目录', 'stCachePick'),
    )

  for (const btn of dialog.querySelectorAll('[data-theme-choice]')) {
    btn.onclick = async () => {
      const mode = btn.dataset.themeChoice
      if (typeof applyTheme === 'function') applyTheme(mode)
      updateThemeCards(mode)
      try {
        const next = await postJson('settings', { theme: mode })
        if (latestManifest) latestManifest.settings = next
      } catch {}
    }
  }

  $('stCloseBehavior').onchange = async () => {
    try {
      const next = await postJson('settings', { closeBehavior: $('stCloseBehavior').value })
      if (latestManifest) latestManifest.settings = next
    } catch {}
  }

  $('stFflogsBtn').onclick = async () => {
    const ff = latestManifest?.fflogs
    setMsg('stFflogsMsg', '')
    try {
      if (ff?.mode === 'oauth') {
        const res = await postJson('fflogs-logout')
        if (latestManifest) latestManifest.fflogs = res.fflogs
        syncFromManifest(latestManifest)
      } else {
        setMsg('stFflogsMsg', '正在打开浏览器登录…')
        await postJson('fflogs-login')
        setMsg('stFflogsMsg', '请在打开的浏览器中完成 FFLogs 登录授权。')
      }
    } catch (e) {
      setMsg('stFflogsMsg', e.message, 'err')
    }
  }

  for (const tabBtn of dialog.querySelectorAll('.st-tab')) {
    tabBtn.onclick = () => switchTab(tabBtn.dataset.tab)
  }

  entry.onclick = () => openSettings({ guided: false })
  $('stClose').onclick = () => {
    if (guided) {
      if (!hasValidLogDir()) return blockMissingLog()
      void finishGuide()
    } else dialog.close()
  }
  dialog.addEventListener('cancel', (e) => {
    if (guided && !hasValidLogDir()) {
      e.preventDefault()
      blockMissingLog()
    }
  })
  dialog.addEventListener('close', () => {
    accountsHooks?.onDeactivate?.()
    if (guided && hasValidLogDir()) {
      guided = false
      renderGuide()
      void markInitialized()
    }
  })

  async function exportToDirectory(kind, payload) {
    try {
      const res = await postJson('export-file', { kind, ...payload })
      showToast('已导出：' + res.name + '（目录：' + res.dir + '）', { openPath: res.file })
      return res
    } catch (e) {
      showToast('导出失败：' + e.message, { error: true })
      throw e
    }
  }

  window.WhatHappenSettings = {
    open: openSettings,
    switchTab,
    sync: syncFromManifest,
    exportToDirectory,
    showToast,
    getExportDir: () => latestManifest?.settings?.exportDir || '',
    mountAccounts(hooks) {
      accountsHooks = hooks
      return $('stAccountsMount')
    },
  }
})()
