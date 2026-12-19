import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'

const root = import.meta.dirname
const appRoot = path.resolve(root, '..')

// Fill in your FFLogs Public Client ID (registered without Client Secret, with PKCE enabled).
// Registered Redirect URI must match REDIRECT_URI exactly.
export const DEFAULT_PUBLIC_CLIENT_ID = '01a28b1b-9b49-738e-89bf-d92d2c7fb8f9'
export const REDIRECT_PORT = 47291
export const REDIRECT_PATH = '/fflogs/callback'
export const REDIRECT_URI = `http://127.0.0.1:${REDIRECT_PORT}${REDIRECT_PATH}`
const DEFAULT_ORIGIN = 'https://cn.fflogs.com'

const tokenFile = () =>
  path.resolve(process.env.RAIDSCOPE_STATE || path.join(appRoot, 'state'), 'fflogs-oauth.json')

function protect(value, decrypt = false) {
  if (!value) return ''
  if (process.platform !== 'win32') return value
  const script =
    '$ErrorActionPreference="Stop";Add-Type -AssemblyName System.Security;' +
    '$b=[Convert]::FromBase64String([Console]::ReadLine());' +
    '[Console]::Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::' +
    (decrypt ? 'Unprotect' : 'Protect') +
    '($b,$null,"CurrentUser")))'
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input: (decrypt ? value : Buffer.from(value).toString('base64')) + '\n',
    windowsHide: true,
    timeout: 8000,
    encoding: 'utf8',
  })
  if (r.status !== 0 || !r.stdout.trim()) throw Error('本机登录凭据处理失败，请重新登录 FFLogs')
  return decrypt ? Buffer.from(r.stdout.trim(), 'base64').toString() : r.stdout.trim()
}

function readLocalConfig() {
  const file = path.join(appRoot, 'fflogs.local.json')
  if (!fs.existsSync(file)) return {}
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return {}
  }
}

export function getOAuthConfig() {
  const local = readLocalConfig()
  const clientId = String(
    process.env.FFLOGS_PUBLIC_CLIENT_ID || local.publicClientId || DEFAULT_PUBLIC_CLIENT_ID || '',
  ).trim()
  const rawOrigin = String(
    process.env.FFLOGS_OAUTH_ORIGIN || local.oauthOrigin || DEFAULT_ORIGIN,
  ).trim()
  const origin = /^https?:\/\//i.test(rawOrigin) ? rawOrigin.replace(/\/+$/, '') : DEFAULT_ORIGIN
  const redirectUri = String(process.env.FFLOGS_REDIRECT_URI || local.redirectUri || REDIRECT_URI).trim()
  return { clientId, origin, redirectUri }
}

export function readStoredOAuth() {
  const file = tokenFile()
  if (!fs.existsSync(file)) return null
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    if (!raw || typeof raw !== 'object' || !raw.accessTokenEnc) return null
    return raw
  } catch {
    return null
  }
}

function writeStoredOAuth(record) {
  const file = tokenFile()
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
    fs.renameSync(tmp, file)
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
  }
}

export function clearOAuth() {
  const file = tokenFile()
  try {
    fs.rmSync(file, { force: true })
  } catch {}
}

function hasLocalClientSecret() {
  const local = readLocalConfig()
  const id = process.env.FFLOGS_CLIENT_ID || local.clientId
  const secret = process.env.FFLOGS_CLIENT_SECRET || local.clientSecret
  return Boolean(process.env.FFLOGS_ACCESS_TOKEN || (id && secret))
}

let pendingLogin = null

export function oauthStatus() {
  const { clientId, origin } = getOAuthConfig()
  const stored = readStoredOAuth()
  if (stored) {
    return {
      loggedIn: true,
      mode: 'oauth',
      user: stored.user?.name || 'FFLogs 用户',
      origin: stored.origin || origin,
      hasPublicClient: !!clientId,
      pending: !!pendingLogin,
    }
  }
  if (hasLocalClientSecret()) {
    return {
      loggedIn: true,
      mode: 'client',
      user: 'API 密钥',
      origin,
      hasPublicClient: !!clientId,
      pending: !!pendingLogin,
    }
  }
  return {
    loggedIn: false,
    mode: 'none',
    user: '',
    origin,
    hasPublicClient: !!clientId,
    pending: !!pendingLogin,
    error: pendingLogin?.error || '',
  }
}

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function fetchUserProfile(origin, accessToken) {
  try {
    const res = await fetch(origin + '/api/v2/user', {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query: 'query { userData { currentUser { id name } } }' }),
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return null
    const json = await res.json()
    const u = json?.data?.userData?.currentUser
    return u?.name ? { id: u.id, name: String(u.name) } : null
  } catch {
    return null
  }
}

async function saveTokenResponse({ clientId, origin, data, fallbackRefreshToken = '' }) {
  const accessToken = data?.access_token
  if (!accessToken) throw Error('未能完成 FFLogs 登录授权，请重试')
  const refreshToken = data?.refresh_token || fallbackRefreshToken || ''
  const expiresIn = Number(data?.expires_in) || 3600
  const user = (await fetchUserProfile(origin, accessToken)) || readStoredOAuth()?.user || null
  const record = {
    clientId,
    origin,
    user,
    expiresAt: Date.now() + expiresIn * 1000,
    accessTokenEnc: protect(accessToken, false),
    refreshTokenEnc: refreshToken ? protect(refreshToken, false) : '',
  }
  writeStoredOAuth(record)
  return { accessToken, origin, user }
}

export async function getValidOAuthToken() {
  const stored = readStoredOAuth()
  if (!stored) return null
  const origin = stored.origin || getOAuthConfig().origin
  const clientId = stored.clientId || getOAuthConfig().clientId
  const now = Date.now()
  if (stored.expiresAt && now < stored.expiresAt - 300000) {
    return { accessToken: protect(stored.accessTokenEnc, true), origin }
  }
  if (stored.refreshTokenEnc && clientId) {
    const refreshToken = protect(stored.refreshTokenEnc, true)
    const res = await fetch(origin + '/oauth/token', {
      method: 'POST',
      redirect: 'error',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: refreshToken,
      }),
      signal: AbortSignal.timeout(20000),
    })
    if (res.ok) {
      const json = await res.json()
      const saved = await saveTokenResponse({ clientId, origin, data: json, fallbackRefreshToken: refreshToken })
      return { accessToken: saved.accessToken, origin: saved.origin }
    }
    clearOAuth()
    throw Error('登录已过期，请重新登录 FFLogs')
  }
  clearOAuth()
  throw Error('登录已过期，请重新登录 FFLogs')
}

function openExternalUrl(url) {
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, windowsHide: true, stdio: 'ignore' }).unref()
  }
}

function callbackPage(title, detail, ok) {
  return `<!doctype html><html lang="zh"><meta charset="utf-8"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#09090b;color:#fafafa;font:14px/1.6 'Segoe UI','Microsoft YaHei',sans-serif}
.card{max-width:420px;padding:24px 28px;border-radius:12px;background:#111113;border:1px solid #26262a;text-align:center}
h2{margin:0 0 8px;font-size:18px;color:${ok ? '#10b994' : '#f87171'}}p{margin:0;color:#a1a1aa}</style>
<div class="card"><h2>${title}</h2><p>${detail}</p></div>
${ok ? '<script>setTimeout(()=>window.close(),1500)</script>' : ''}</html>`
}

export function stopPendingOAuth() {
  if (!pendingLogin) return
  clearTimeout(pendingLogin.timer)
  try {
    pendingLogin.server.close()
  } catch {}
  pendingLogin = null
}

export async function startOAuthLogin(options = {}) {
  const { clientId, origin, redirectUri } = getOAuthConfig()
  if (!clientId) {
    throw Error('当前版本未配置网页登录参数，请联系作者或在 fflogs.local.json 中配置自建密钥')
  }
  stopPendingOAuth()
  const verifier = base64url(randomBytes(32))
  const challenge = base64url(createHash('sha256').update(verifier).digest())
  const state = base64url(randomBytes(16))
  const parsedRedirect = new URL(redirectUri)
  const port = Number(parsedRedirect.port) || REDIRECT_PORT
  const pathname = parsedRedirect.pathname || REDIRECT_PATH

  const authUrl = new URL(origin + '/oauth/authorize')
  authUrl.searchParams.set('client_id', clientId)
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('redirect_uri', redirectUri)
  authUrl.searchParams.set('state', state)
  authUrl.searchParams.set('code_challenge', challenge)
  authUrl.searchParams.set('code_challenge_method', 'S256')

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`)
    if (reqUrl.pathname !== pathname) {
      res.writeHead(404)
      res.end()
      return
    }
    const err = reqUrl.searchParams.get('error')
    const code = reqUrl.searchParams.get('code')
    const returnedState = reqUrl.searchParams.get('state')
    if (err || !code || returnedState !== state) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(callbackPage('授权未完成', err === 'access_denied' ? '已取消 FFLogs 授权。' : '登录校验失败，请返回程序重试。', false))
      stopPendingOAuth()
      return
    }
    void (async () => {
      try {
        const tokenRes = await fetch(origin + '/oauth/token', {
          method: 'POST',
          redirect: 'error',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: clientId,
            code,
            redirect_uri: redirectUri,
            code_verifier: verifier,
          }),
          signal: AbortSignal.timeout(20000),
        })
        if (!tokenRes.ok) throw Error('FFLogs 登录授权失败（状态码 ' + tokenRes.status + '），请重试')
        const data = await tokenRes.json()
        await saveTokenResponse({ clientId, origin, data })
        options.onLogin?.()
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(callbackPage('FFLogs 登录成功', '已授权 WhatHappen，可关闭此页面返回程序。', true))
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(callbackPage('登录失败', e.message || '请返回 WhatHappen 重试。', false))
      } finally {
        stopPendingOAuth()
      }
    })()
  })

  await new Promise((resolve, reject) => {
    server.once('error', (e) => {
      reject(
        Error(
          e.code === 'EADDRINUSE'
            ? `本地登录端口 ${port} 被占用，请关闭占用该端口的程序后重试`
            : '无法启动本地登录服务，请检查防火墙或重启程序重试',
        ),
      )
    })
    server.listen(port, '127.0.0.1', () => resolve())
  })

  const timer = setTimeout(() => stopPendingOAuth(), 5 * 60 * 1000)
  timer.unref()
  pendingLogin = { server, timer, authUrl: authUrl.toString() }
  if (options.openBrowser !== false) openExternalUrl(authUrl.toString())
  return { authUrl: authUrl.toString(), redirectUri }
}
