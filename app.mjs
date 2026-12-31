import { updates } from './updates.mjs'
import { manage } from './plugin-store.mjs'
import { maxPackage } from './whp.mjs'
import { forReport } from './plugins.mjs'
import { createInterface } from 'node:readline'
import { manager } from './adapters/manager.mjs'
import { previewKey, remote, imported, fightScope, reportLink, resetSession } from './inputs.mjs'
import { oauthStatus, startOAuthLogin, clearOAuth, stopPendingOAuth } from './adapters/fflogs-auth.mjs'
import { saveWaymarks } from './waymarks.mjs'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import {
  Source,
  defaultPath,
  defaultInput,
  saveDirectory,
  validateDirectory,
} from './source.mjs'
import {
  readSettings,
  updateSettings,
  pickFolder,
  openInExplorer,
  defaultExportDir,
  defaultCacheDir,
} from './settings.mjs'
import { assets, prepare, gameInfo, configureGame } from './resources.mjs'
import { assignments } from './roles.mjs'
import { html, viewScript } from './replay.mjs'
import { recorded } from './core.mjs'
import { review, fmt } from './core.mjs'
import { CdpBrowser, findBrowserBinary } from './cdp-client.mjs'
const root = import.meta.dirname,
  args = process.argv.slice(2)
const arg = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const mode = args[0] || 'ui',
  emit = (o) => console.log(JSON.stringify(o))
const out = path.resolve(arg('--out', readSettings().cacheDir))
const scope = arg('--scope', 'desktop')
const link = arg('--fflogs', '')
const sent = new Set()
const analyze = (p, anon) => {
  const r = review(p, anon, fightScope(p, scope))
  if (p.report && !anon) for (const a of r.party) a.name = a.role
  return r
}
let inputKind = args.includes('--source') ? '启动参数' : defaultInput.kind
let source = new Source(arg('--source', defaultPath), (p) => {
  if (
    ready &&
    !closing &&
    mode === 'watch' &&
    p.mod !== 'generic' &&
    (!source.switching || Math.abs(Date.now() - p.end) < 15000) &&
    !sent.has(p.start) &&
    p.end - p.start >= Number(arg('--min', 30)) * 1000 &&
    (p.outcome === '团灭' || p.outcome === '完成' || args.includes('--all'))
  ) {
    sent.add(p.start)
    dispatch(p)
  }
})
let ready = false,
  err = '',
  browser,
  queue = Promise.resolve(),
  warming,
  closing = false
async function warm() {
  if (warming) return warming
  browser = new CdpBrowser()
  warming = (async () => {
    await browser.launch({ width: 1380, height: 850, scaleFactor: 1 })
    await browser.evaluate("document.body.innerHTML='<canvas width=1380 height=850></canvas>'")
    await browser.evaluate(viewScript())
  })()
  return warming
}
async function render(r) {
  await warm()
  const png = await browser.evaluate(
    'load(' + JSON.stringify({ ...r, hits: undefined, ...assets(r) }) + ').then(()=>cv.toDataURL())',
  )
  fs.mkdirSync(out, { recursive: true })
  const file = path.join(out, 'raid-' + r.start + '-' + randomUUID().slice(0, 8) + '.png')
  fs.writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'))
  return file
}
function dispatch(p) {
  const header = { id: p.start, no: p.no, mod: p.mod, report: p.report }
  prepare([p])
  const r = analyze(p, true)
  if (mode === 'watch' && r.mod === 'generic') return
  if (r.mod === 'generic') r.text += '\n当前副本暂未安装专项插件，已生成基础回放。'
  // Check the actual selection after reading the latest fight, before starting Chromium.
  const delivered = type => mode === 'detail' && arg('--sent-' + type) === previewKey(header)
  const tasks = []
  if (!delivered('image')) {
    queue = queue
      .then(() => render(r))
      .then((file) => emit({ ...header, type: 'image', file }))
      .catch(async (e) => {
        if (mode === 'render' || mode === 'detail') process.exitCode = 1
        emit({ ...header, type: 'error', stage: 'image', message: e.message })
        await browser?.close()
        warming = null
      })
    tasks.push(queue)
  }
  if (!delivered('text'))
    tasks.push(Promise.resolve().then(() => emit({ ...header, type: 'text', text: r.text })))
  if (mode === 'detail')
    tasks.push(
      Promise.resolve()
        .then(() => {
          const file = path.join(out, 'WhatHappen-' + p.no + '-' + randomUUID().slice(0, 8) + '.html')
          fs.mkdirSync(out, { recursive: true })
          fs.writeFileSync(file, html(r, true))
          emit({ ...header, type: 'replay', file })
        })
        .catch(() => {
          process.exitCode = 1
          emit({ ...header, type: 'error', stage: 'replay', message: '回放文件生成失败' })
        }),
    )
  return Promise.allSettled(tasks)
}
function read() {
  if (!source.input) {
    err = '尚未配置 ACT 日志目录，请在「设置 → 文件目录」中选择'
    return
  }
  try {
    source.read()
    err = ''
  } catch (e) {
    const message = '本地日志不可用，请在「设置 → 文件目录」中检查 ACT 日志目录'
    if (mode !== 'ui' && err !== message) emit({ type: 'error', message: message })
    err = message
  }
}
let external = null,
  revision = 0
function all() {
  if (external) return external
  const e = source.engine
  return e.active ? [...e.history, e.active] : e.history
}
let connectors
const uiClients = new Set()
let closePromptTimer = null,
  uiEverConnected = false
function serve() {
  const update=updates(()=>!!source.engine.active||closing,close)
  connectors = manager(process.env.RAIDSCOPE_CONNECTOR_DIR || root, undefined, () => readSettings().cacheDir)
  const token = '/' + randomUUID() + '/'
  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    )
    res.setHeader('Referrer-Policy', 'no-referrer')
    const fail = () => {
      res.writeHead(404)
      res.end()
    }
    if (!req.url.startsWith(token)) return fail()
    const action = req.url.slice(token.length)
    if (action === 'updates' && req.method === 'POST' && req.headers['x-raidscope'] === 'desktop') {
      res.setHeader('Content-Type','application/json; charset=utf-8')
      update(req.headers['x-update-action'],req.headers['x-update-id'],req.headers['x-update-version'])
        .then(value=>res.end(JSON.stringify(value))).catch(e=>{
          res.statusCode=400
          res.end(JSON.stringify({error:/^[一-龥]/.test(e.message)?e.message:'操作失败，请检查网络、磁盘空间与目录权限'}))
        })
      return
    }
    if (action === 'plugins' && req.method === 'POST' && req.headers['x-raidscope'] === 'desktop') {
      res.setHeader('Content-Type','application/json; charset=utf-8')
      void (async () => {
        const op=req.headers['x-plugin-action']
        const chunks=[]
        let size=0
        for await (const chunk of req) {
          size+=chunk.length
          if (size>maxPackage) throw Error('插件包不能超过 16 MB')
          chunks.push(chunk)
        }
        res.end(JSON.stringify(await manage(op,req.headers['x-plugin-id'],Buffer.concat(chunks))))
      })().catch(e=>{
        res.statusCode=400
        res.end(JSON.stringify({error:/^[一-龥]/.test(e.message)?e.message:'插件操作失败，请检查插件包是否完整或程序目录是否可写入'}))
      })
      return
    }
    if (action === 'connections' && req.method === 'POST' && req.headers['x-raidscope'] === 'desktop') {
      res.setHeader('Content-Type','application/json; charset=utf-8')
      void (async () => {
        let body = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body += chunk
          if (body.length > 8192) throw Error('请求过长')
        }
        res.end(JSON.stringify(await connectors.request(JSON.parse(body))))
      })().catch(e => {
        res.statusCode = 400
        res.end(JSON.stringify({ error: /^[\u4e00-\u9fff]/.test(e.message) ? e.message : '请检查配置与文件写入权限' }))
      })
      return
    }
    if (
      req.method === 'POST' &&
      ['settings', 'pick-folder', 'open-folder', 'export-file', 'fflogs-login', 'fflogs-logout'].includes(action) &&
      req.headers['x-raidscope'] === 'desktop'
    ) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      void (async () => {
        const limit = action === 'export-file' ? 24 * 1024 * 1024 : 8192
        let body = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body += chunk
          if (body.length > limit) throw Error('请求数据过大')
        }
        const payload = body ? JSON.parse(body) : {}
        if (action === 'settings') {
          const next = Object.keys(payload).length ? updateSettings(payload) : readSettings()
          return res.end(
            JSON.stringify({
              ...next,
              defaultExportDir: defaultExportDir(),
              defaultCacheDir: defaultCacheDir(),
            }),
          )
        }
        if (action === 'pick-folder') {
          const picked = await pickFolder(payload.initialDir, payload.title)
          return res.end(JSON.stringify({ path: picked, cancelled: !picked }))
        }
        if (action === 'open-folder') {
          openInExplorer(payload.path)
          return res.end(JSON.stringify({ ok: true }))
        }
        if (action === 'fflogs-login') {
          const started = await startOAuthLogin({ onLogin: () => resetSession() })
          return res.end(JSON.stringify({ ok: true, ...started }))
        }
        if (action === 'fflogs-logout') {
          stopPendingOAuth()
          clearOAuth()
          resetSession()
          return res.end(JSON.stringify({ ok: true, fflogs: oauthStatus() }))
        }
        if (action === 'export-file') {
          const { kind, start, timeMs, pngDataUrl } = payload
          const dir = readSettings().exportDir
          fs.mkdirSync(dir, { recursive: true })
          const nowDate = new Date()
          const pad = (n) => String(n).padStart(2, '0')
          const stamp =
            nowDate.getFullYear() +
            pad(nowDate.getMonth() + 1) +
            pad(nowDate.getDate()) +
            '-' +
            pad(nowDate.getHours()) +
            pad(nowDate.getMinutes()) +
            pad(nowDate.getSeconds())
          if (kind === 'png') {
            const m = typeof pngDataUrl === 'string' && pngDataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/)
            if (!m) throw Error('缩略图数据无效')
            const p = all().find((x) => x.start === Number(start))
            const no = p ? p.no : 0
            const ms = Math.max(0, Math.floor(Number(timeMs) || 0))
            const name = 'WhatHappen-' + no + '-' + ms + 'ms-' + stamp + '.png'
            const file = path.join(dir, name)
            fs.writeFileSync(file, Buffer.from(m[1], 'base64'))
            return res.end(JSON.stringify({ ok: true, file, dir, name }))
          }
          if (kind === 'clip' || kind === 'full') {
            const p = all().find((x) => x.start === Number(start))
            if (!p) throw Error('未找到对应的战斗记录')
            const name =
              'WhatHappen-' + p.no + '-' + (kind === 'full' ? 'full' : 'clip') + '-' + stamp + '.html'
            const file = path.join(dir, name)
            fs.writeFileSync(file, html(analyze(p, true), kind === 'full'), 'utf8')
            return res.end(JSON.stringify({ ok: true, file, dir, name }))
          }
          throw Error('不支持的导出类型')
        }
      })().catch((e) => {
        res.statusCode = 400
        res.end(
          JSON.stringify({
            error: /^[\u4e00-\u9fff]/.test(e.message) ? e.message : '操作失败，请检查目录和写入权限',
          }),
        )
      })
      return
    }
    if (
      req.method === 'POST' &&
      ['import', 'local', 'report', 'fights', 'directory', 'game'].includes(action) &&
      req.headers['x-raidscope'] === 'desktop'
    ) {
      void (async () => {
        let fights = null
        if (action === 'import') fights = await imported(req)
        else if (action !== 'local') {
          let body = ''
          req.setEncoding('utf8')
          for await (const chunk of req) {
            body += chunk
            if (body.length > 4096) throw Error('链接过长')
          }
          const { url, fight, directory, auto } = JSON.parse(body)
          if (action === 'game') {
            configureGame(directory, auto === true)
            return res.end(JSON.stringify(gameInfo()))
          }
          if (action === 'directory') {
            if (process.env.RAIDSCOPE_LOGS)
              throw Error('当前使用 RAIDSCOPE_LOGS 环境变量，请先取消设置并重启')
            const next = new Source(validateDirectory(directory))
            try {
              next.read()
            } catch {
              throw Error('无法读取最新日志，请检查文件权限及格式')
            }
            saveDirectory(next.input)
            source = next
            inputKind = '手动指定'
            err = ''
            external = null
            revision++
            prepare(all())
            return res.end(JSON.stringify({ path: next.input, kind: inputKind }))
          }
          if (action === 'fights') return res.end(JSON.stringify(await remote(url, undefined, true)))
          fights = [await remote(url, fight)]
        }
        if (fights) prepare(fights)
        external = fights
        revision++
        res.end('ok')
      })().catch((e) => {
        res.writeHead(400)
        res.end(e.message)
      })
      return
    }
    if (
      req.method === 'POST' &&
      (req.url === token + 'roles' || req.url === token + 'waymarks') &&
      req.headers['content-type'] === 'application/json'
    ) {
      let body = ''
      req.on('data', (chunk) => {
        body += chunk
        if (body.length > 2048) req.destroy()
      })
      req.on('end', () => {
        try {
          const obj = JSON.parse(body),
            p = all().find((a) => a.start === obj.start)
          if (!p) throw Error('记录已切换')
          if (req.url === token + 'waymarks') {
            try {
              res.end(JSON.stringify(saveWaymarks(p, obj)))
            } catch (e) {
              res.writeHead(400)
              res.end(e.message)
            }
            return
          }
          assignments(p, fightScope(p, scope), obj)
          res.end('ok')
        } catch {
          res.writeHead(409)
          res.end('changed')
        }
      })
      return
    }
    if (req.method !== 'GET') return fail()
    const route = req.url.slice(token.length) || 'index.html'
    if (route === 'assets/whathappen_icon.ico') {
      res.setHeader('Content-Type', 'image/x-icon')
      return res.end(route === 'view.js' ? viewScript() : fs.readFileSync(path.join(root, route)))
    }
    if (['index.html', 'player.js', 'view.js', 'settings.js', 'connections.js', 'plugin-panel.js', 'update-panel.js'].includes(route)) {
      res.setHeader(
        'Content-Type',
        route.endsWith('html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
      )
      return res.end(route === 'view.js' ? viewScript() : fs.readFileSync(path.join(root, route)))
    }
    if (route === 'events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      })
      res.write(': connected\n\n')
      uiClients.add(res)
      uiEverConnected = true
      if (closePromptTimer) {
        clearTimeout(closePromptTimer)
        closePromptTimer = null
      }
      const ping = setInterval(() => {
        try {
          res.write(': ping\n\n')
        } catch {}
      }, 15000)
      ping.unref()
      req.on('close', () => {
        clearInterval(ping)
        uiClients.delete(res)
        if (args.includes('--tray') && uiEverConnected && uiClients.size === 0 && !closing) {
          clearTimeout(closePromptTimer)
          closePromptTimer = setTimeout(() => {
            closePromptTimer = null
            if (uiClients.size > 0 || closing) return
            const behavior = readSettings().closeBehavior
            if (behavior === 'exit') void close()
            else if (behavior === 'ask') console.log('WH_TRAY_ASK_CLOSE')
          }, 450)
          closePromptTimer.unref()
        }
      })
      return
    }
    res.setHeader('Content-Type', 'application/json')
    if (/^export\/\d+(?:\/full)?$/.test(route)) {
      const p = all().find((p) => p.start === +route.split('/')[1])
      if (!p) return fail()
      res.setHeader('Content-Disposition', 'attachment; filename=WhatHappen-' + p.no + '.html')
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      return res.end(html(analyze(p, true), route.endsWith('/full')))
    }
    if (route === 'manifest')
      return res.end(
        JSON.stringify({
          generation: revision + ':' + (external ? 'file' : source.generation),
          input: external ? (external[0].report ? 'FFLogs' : '导入日志') : '本地监听',
          error: external ? '' : err,
          connectors: connectors.summary(),
          fflogs: oauthStatus(),
          settings: {
            ...readSettings(),
            defaultExportDir: defaultExportDir(),
            defaultCacheDir: defaultCacheDir(),
          },
          game: gameInfo(),
          directory: {
            path: source.input,
            kind: inputKind,
            file: source.file ? path.basename(source.file) : '',
            error: err,
            locked: !!process.env.RAIDSCOPE_LOGS,
          },
          rows: all().map((p) => ({
            id: p.no,
            state: p.outcome,
            active: p === source.engine.active,
            label: '#' + p.no + '  ' + p.zone.name + ' · ' + fmt(p.end - p.start) + ' ' + p.outcome,
          })),
        }),
      )
    if (/^(?:pull|live)\/\d+$/.test(route)) {
      const p = all().find((p) => p.no === +route.split('/')[1])
      if (!p) return fail()
      const live = route.startsWith('live/')
      const slice = live
        ? {
            ...p,
            encounter: p.encounter,
            party: p.party.map((a) => {
              const from = a.track.findLastIndex((v) => v[0] < p.end - 3500)
              return {
                ...a,
                track: a.track.slice(Math.max(0, from)),
                buffs: a.buffs.filter((b) => b[1] >= p.end - 3500),
              }
            }),
          }
        : p
      const reviewed = analyze(slice, false)
      return res.end(JSON.stringify({ ...reviewed, ...assets(reviewed) }))
    }
    fail()
  })
  server.listen(0, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port + token
    const stage=process.env.WH_UPDATE_CHECK
    if(stage && /^\.wh-update-[a-f0-9-]{36}$/.test(stage)) {
      fs.writeFileSync(path.join(root,stage,'ready'),'ok')
      fs.rmSync(path.join(root,'.wh-update-error'),{force:true})
      delete process.env.WH_UPDATE_CHECK
    }
    console.log(url)
    const show = () => {
      spawn(findBrowserBinary(), ['--app=' + url], { detached: true, stdio: 'ignore' }).unref()
    }
    if (args.includes('--tray')) {
      const input = createInterface({ input: process.stdin })
      input.on('line', line => {
        if (line === 'exit') void close()
        if (line === 'show' && !closing) show()
        if (line.startsWith('close:') && !closing) {
          const [, action, remember] = line.split(':')
          if (action === 'tray') {
            if (remember === '1') {
              try { updateSettings({ closeBehavior: 'tray' }) } catch {}
            }
          } else if (action === 'exit') {
            if (remember === '1') {
              try { updateSettings({ closeBehavior: 'exit' }) } catch {}
            }
            void close()
          } else if (action === 'cancel') {
            show()
          }
        }
      })
      input.on('close', () => void close())
    }
    if (!args.includes('--quiet')) show()
  })
}
async function close() {
  if (closing) return
  closing = true
  clearTimeout(closePromptTimer)
  const hadClients = uiClients.size > 0
  for (const res of [...uiClients]) {
    try {
      res.write('event: shutdown\ndata: {}\n\n')
      res.end()
    } catch {}
    uiClients.delete(res)
  }
  connectors?.close()
  stopPendingOAuth()
  clearInterval(timer)
  await queue
  await warming?.catch(() => {})
  await browser?.close()
  if (hadClients) await new Promise((r) => setTimeout(r, 220))
  process.exit(0)
}
let timer
if (mode === 'watch') warm().catch(() => {})
if (link) {
  try {
    reportLink(link)
    if (mode === 'list') {
      emit(await remote(link, undefined, true))
      process.exit(0)
    }
    if (mode === 'ui') {
      external = [await remote(link, arg('--fight'))]
      read()
    } else if (mode !== 'watch') source.engine.history.push(await remote(link, arg('--fight')))
  } catch (e) {
    emit({ type: 'error', message: e.message })
    process.exit(1)
  }
} else if (mode === 'ui' || mode === 'watch') read()
else {
  read()
  if (err) {
    process.exitCode = 1
    process.exit(1)
  }
}
ready = true
const history = source.engine.history
const reqNo = arg('--fight', 'latest')
const chosen = link
  ? history.at(-1)
  : args.includes('--start')
    ? all().find((p) => p.start === +arg('--start'))
    : reqNo === 'latest'
      ? history.at(-1)
      : history.find((p) => p.no === +reqNo)
if (['ui', 'watch'].includes(mode)) prepare(all())
if (mode === 'ui' || mode === 'watch') {
  if (!link || mode === 'ui') timer = setInterval(read, 350)
  else if (mode === 'watch') {
    let initial = true
    const pollRemote = async () => {
      try {
        const rows = (await remote(link, undefined, true)).filter(row => forReport(row.encounter).report)
        if (initial) {
          for (const row of rows) sent.add(row.fight)
          if (args.includes('--latest')) sent.delete(rows.at(-1)?.fight)
          initial = false
        }
        for (const row of rows) {
          if (closing || sent.has(row.fight) || row.seconds < Number(arg('--min', 30))) continue
          const p = await remote(link, row.fight)
          if (closing) return
          sent.add(row.fight)
          await dispatch(p)
        }
      } catch (e) {
        emit({ type: 'error', message: e.message })
      }
      if (!closing) timer = setTimeout(pollRemote, 30000)
    }
    void pollRemote()
  }
  if (mode === 'ui') serve()
  else {
    emit({ type: 'ready', count: history.length })
    if (args.includes('--latest') && chosen && chosen.mod !== 'generic') dispatch(chosen)
    if (args.includes('--pipe')) {
      process.stdin.resume()
      process.stdin.on('end', close)
      process.stdin.on('data', close)
    }
  }
  process.on('SIGINT', close)
  process.on('SIGTERM', close)
} else if (mode === 'list')
  emit(
    history.map((p) => ({
      no: p.no,
      zone: p.zone,
      start: p.start,
      ms: p.end - p.start,
      outcome: p.outcome,
    })),
  )
else if (mode === 'roles') {
  const p = args.includes('--start') ? chosen : source.engine.active || chosen
  try {
    if (!p || p.party.length !== 8) throw Error('暂无完整八人小队')
    const code = arg('--code', '')
    if (
      code &&
      source.engine.zone.id === p.zone.id &&
      source.engine.ids.length &&
      (source.engine.ids.length !== 8 ||
        source.engine.ids.some((id) => !p.party.some((a) => a.id === id)))
    )
      throw Error('人员已变化，请在下一把开始后重新查看职能')
    const a = assignments(p, fightScope(p, scope), code ? { key: arg('--key', ''), code } : null)
    emit({
      type: 'roles',
      id: p.start,
      key: a.key,
      text:
        '#' +
        p.no +
        ' · ' +
        (code ? '职能已保存' : '按编号指定职能 · ' + a.source) +
        '\n' +
        a.description +
        (a.party.length === 8
          ? '\n换位时对调对应两人的数字，其他位不动。\n/复盘 职能 ' + a.code
          : '\n不足八人，暂不可调整。'),
    })
  } catch (e) {
    emit({ type: 'error', message: e.message })
  }
} else if (mode === 'status') {
  const p = source.engine.active || chosen
  if (!p) emit({ state: 'idle' })
  else {
    const r = analyze(p, true)
    emit({
      state: p.outcome,
      zone: p.zone,
      mod: p.mod,
      no: p.no,
      at: p.end,
      marks: p.marks.at(-1)?.[1] || {},
      party: r.party.map((a, i) => ({
        slot: i + 1,
        job: a.job,
        sample: a.track.at(-1),
        buffs: a.buffs.filter((b) => b[0] <= p.end && b[1] > p.end).map((b) => b[2]),
      })),
    })
  }
} else if (!chosen) {
  emit({ type: 'error', message: '未找到已结束的战斗' })
  process.exitCode = 1
} else if (mode === 'json') emit(analyze(chosen, true))
else if (mode === 'events') emit(recorded(chosen))
else if (mode === 'replay') {
  const file = path.join(out, 'WhatHappen-' + chosen.start + '-' + randomUUID().slice(0, 8) + '.html')
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(file, html(analyze(chosen, true), args.includes('--full')))
  emit({ type: 'replay', id: chosen.start, no: chosen.no, file })
} else if (mode === 'render' || mode === 'detail') {
  await dispatch(chosen)
  await browser?.close()
} else throw Error('ui | watch | list | json | render')
