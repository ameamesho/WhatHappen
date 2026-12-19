/**
 * 零依赖 Chrome / Edge 无头 CDP 控制封装 (Node 22+ 原生 WebSocket & fetch)
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

export function findBrowserBinary() {
  const candidates = [
    process.env.FFXIV_ANALYZER_BROWSER,
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean)

  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  throw new Error(
    '未在本机找到 Chrome 或 Edge 浏览器，请设置环境变量 FFXIV_ANALYZER_BROWSER 指定浏览器路径。',
  )
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close(() => resolve(port))
    })
  })
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

export class CdpBrowser {
  constructor() {
    this.proc = null
    this.ws = null
    this.userDataDir = ''
    this.port = 0
    this.msgId = 0
    this.pending = new Map()
  }

  async launch({ width = 1280, height = 1400, scaleFactor = 2 } = {}) {
    const bin = findBrowserBinary()
    this.port = await getFreePort()
    this.userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ffxiv-analyzer-cdp-'))

    const args = [
      '--headless=new',
      `--remote-debugging-port=${this.port}`,
      `--user-data-dir=${this.userDataDir}`,
      `--window-size=${width},${height}`,
      `--force-device-scale-factor=${scaleFactor}`,
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-extensions',
      '--remote-allow-origins=*',
      '--lang=zh-CN',
      'about:blank',
    ]

    // Some hosts omit Windows AppData paths. Keep browser data inside this launch's temporary profile.
    const env = { ...process.env }
    if (process.platform === 'win32') {
      for (const [key, folder] of [['LOCALAPPDATA', 'Local'], ['APPDATA', 'Roaming']]) {
        if (process.env[key]) continue
        env[key] = path.join(this.userDataDir, 'AppData', folder)
        fs.mkdirSync(env[key], { recursive: true })
      }
    }
    this.proc = spawn(bin, args, {
      env,
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    })

    let stderrBuf = ''
    this.proc.stderr?.on('data', (d) => {
      stderrBuf += d.toString()
      if (stderrBuf.length > 4000) stderrBuf = stderrBuf.slice(-4000)
    })

    // 等待 CDP 端口就绪
    let wsUrl = ''
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline) {
      if (this.proc.exitCode !== null) {
        throw new Error(`无头浏览器提前退出 (code=${this.proc.exitCode}): ${stderrBuf.slice(-400)}`)
      }
      try {
        const res = await fetch(`http://127.0.0.1:${this.port}/json/list`, {
          signal: AbortSignal.timeout(1500),
        })
        if (res.ok) {
          const targets = await res.json()
          const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
          if (pageTarget) {
            wsUrl = pageTarget.webSocketDebuggerUrl
            break
          }
        }
      } catch {}
      await sleep(180)
    }

    if (!wsUrl) {
      await this.close()
      throw new Error(`无法连接无头浏览器 CDP 端口 ${this.port}`)
    }

    await this._connectWs(wsUrl)
    await this.send('Page.enable')
    await this.send('Runtime.enable')
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: scaleFactor,
      mobile: false,
    })
    // 强制暗黑配色
    await this.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }],
    })
  }

  _connectWs(wsUrl) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl)
      this.ws = ws
      ws.addEventListener('open', () => resolve())
      ws.addEventListener('error', (err) =>
        reject(new Error(`CDP WebSocket 连接失败: ${err?.message || 'error'}`)),
      )
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data))
          if (msg.id && this.pending.has(msg.id)) {
            const { resolve: res, reject: rej } = this.pending.get(msg.id)
            this.pending.delete(msg.id)
            if (msg.error) rej(new Error(`CDP ${msg.error.message || JSON.stringify(msg.error)}`))
            else res(msg.result)
          }
        } catch {}
      })
      ws.addEventListener('close', () => {
        for (const { reject: rej } of this.pending.values()) {
          rej(new Error('CDP 连接已关闭'))
        }
        this.pending.clear()
      })
    })
  }

  send(method, params = {}, timeoutMs = 30_000) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP WebSocket 未连接'))
    }
    const id = ++this.msgId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP 调用超时: ${method}`))
      }, timeoutMs)
      timer.unref?.()
      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer)
          resolve(val)
        },
        reject: (err) => {
          clearTimeout(timer)
          reject(err)
        },
      })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async navigate(url, timeoutMs = 35_000) {
    await this.send('Page.navigate', { url }, timeoutMs)
    await this.waitFor(`document.readyState === 'complete'`, timeoutMs)
  }

  async evaluate(expression, { awaitPromise = true, timeoutMs = 30_000 } = {}) {
    const res = await this.send(
      'Runtime.evaluate',
      {
        expression,
        returnByValue: true,
        awaitPromise,
      },
      timeoutMs,
    )
    if (res?.exceptionDetails) {
      const desc =
        res.exceptionDetails?.exception?.description ||
        res.exceptionDetails?.text ||
        'JS evaluation error'
      throw new Error(desc)
    }
    return res?.result?.value
  }

  async waitFor(expression, timeoutMs = 25_000, pollMs = 250) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      try {
        const val = await this.evaluate(expression, { awaitPromise: false, timeoutMs: 5000 })
        if (val) return val
      } catch {}
      await sleep(pollMs)
    }
    throw new Error(`等待页面条件超时 (${timeoutMs}ms): ${expression.slice(0, 120)}`)
  }

  async captureClip(clip, scale = 2) {
    const res = await this.send(
      'Page.captureScreenshot',
      {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: true,
        clip: {
          x: Math.max(0, Math.floor(clip.x)),
          y: Math.max(0, Math.floor(clip.y)),
          width: Math.max(1, Math.ceil(clip.width)),
          height: Math.max(1, Math.ceil(clip.height)),
          scale,
        },
      },
      30_000,
    )
    return Buffer.from(res.data, 'base64')
  }

  async renderHtmlToPng(html, { width = 1140, scale = 2 } = {}) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height: 1200,
      deviceScaleFactor: scale,
      mobile: false,
    })
    const frameTree = await this.send('Page.getFrameTree')
    const frameId = frameTree.frameTree.frame.id
    await this.send('Page.setDocumentContent', { frameId, html })
    await this.waitFor(
      `Array.from(document.images).every(img => img.complete && img.naturalWidth > 0)`,
      15_000,
      100,
    )
    await sleep(120)
    const rect = await this.evaluate(`(() => {
      const el = document.getElementById('card-root') || document.body;
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    })()`)
    return this.captureClip(rect, scale)
  }

  async close() {
    try {
      this.ws?.close()
    } catch {}
    this.ws = null
    if (this.proc) {
      try {
        this.proc.kill('SIGKILL')
      } catch {}
      this.proc = null
    }
    if (this.userDataDir) {
      const dir = this.userDataDir
      this.userDataDir = ''
      // Windows 下 Chrome 退出稍有文件锁延迟，尝试清理
      for (let i = 0; i < 5; i++) {
        try {
          fs.rmSync(dir, { recursive: true, force: true })
          break
        } catch {
          await sleep(200)
        }
      }
    }
  }
}
