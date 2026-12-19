import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { CdpBrowser } from '../cdp-client.mjs'
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'raid-directory-'))
const state = path.join(temp, 'settings'),
  folder = path.join(temp, '中文 ACT', 'FFXIVLogs'),
  empty = path.join(temp, 'empty'),
  exportDir = path.join(temp, '导出目录'),
  cacheDir = path.join(temp, '缓存目录')
const env = { ...process.env, RAIDSCOPE_STATE: state, RAIDSCOPE_CONNECTOR_DIR: temp, RAIDSCOPE_LOGS: '' }
const setting = path.join(state, 'log-directory.json')
const appSetting = path.join(state, 'app-settings.json')
const browser = new CdpBrowser()
let child
try {
  fs.mkdirSync(folder, { recursive: true })
  fs.mkdirSync(empty)
  const log = path.join(folder, 'Network_sample.log')
  const row = (type, t, value) =>
    type + '|2026-01-01T00:00:0' + t + '.0000000+09:00|' + value + '|hash\n'
  fs.writeFileSync(
    log,
    row('01', 1, 'FF|路径测试') +
      row('11', 2, '1|10000001') +
      row('03', 2, '10000001|测试|15|64|0|0||0|0|300|400|500|10000|||99|101|0|0') +
      row('260', 3, '1|0|1|0') +
      row('33', 8, '1|8000000D|00'),
  )
  child = spawn(process.execPath, ['app.mjs', 'ui', '--quiet'], {
    cwd: path.dirname(import.meta.dirname),
    windowsHide: true,
    env,
  })
  child.stderr.pipe(process.stderr)
  const url = String((await once(child.stdout, 'data'))[0]).trim()
  await browser.launch({ width: 1440, height: 1000, scaleFactor: 1 })
  await browser.navigate(url)
  await browser.waitFor("el('settingsDialog')?.open && !el('stGuide').hidden", 5000)
  // Step 1 must block skip/next/tab-switch/close before ACT log directory is configured
  assert.ok(await browser.evaluate("el('stGuideSkip').disabled && el('stGuideNext').disabled"))
  await browser.evaluate("el('stClose').click()")
  assert.ok(await browser.evaluate("el('settingsDialog').open && el('stLogMsg').textContent.includes('必填')"))
  await browser.evaluate("document.querySelector('[data-tab=style]').click()")
  assert.ok(await browser.evaluate("!el('stPaneDirs').hidden && el('stPaneStyle').hidden"))
  const setInput = (id, dir) =>
    browser.evaluate(
      `(()=>{const n=el(${JSON.stringify(id)});n.value=${JSON.stringify(dir)};n.dispatchEvent(new Event('input'));n.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))})()`,
    )
  const setLog = (dir) => setInput('stLogInput', dir)
  if (process.argv[2]) {
    const game = path.resolve(process.argv[2])
    await setInput('stGameInput', empty)
    await browser.waitFor("el('stGameMsg').textContent.includes('未找到')", 4000)
    await setInput('stGameInput', game)
    await browser.waitFor("el('stGameMsg').textContent.includes('已定位到')", 5000)
    assert.ok(fs.existsSync(path.join(state, 'game-directory.json')))
    console.log('PASS 游戏目录设置、自动定位 game、无效路径提示、保存重启')
  }
  await setLog(log)
  await browser.waitFor("el('stLogMsg').textContent.includes('单个文件')", 3000)
  assert.ok(!fs.existsSync(setting))
  await setLog('"' + folder + '"')
  await browser.waitFor("data && data.zone.name==='路径测试' && el('stLogMsg').textContent.includes('已生效')", 6000)
  assert.equal(JSON.parse(fs.readFileSync(setting, 'utf8')).directory, folder)
  await setInput('stExportInput', exportDir)
  await browser.waitFor("el('stExportMsg').textContent.includes('已生效')", 4000)
  await setInput('stCacheInput', cacheDir)
  await browser.waitFor("el('stCacheMsg').textContent.includes('已生效')", 4000)
  // Now ACT log dir is valid -> step 1/2/3 skip buttons should work cleanly
  await browser.waitFor("!el('stGuideSkip').disabled", 3000)
  await browser.evaluate("el('stGuideSkip').click()")
  await browser.waitFor("!el('stPaneStyle').hidden", 2000)
  await browser.evaluate("el('stCloseBehavior').value='tray';el('stCloseBehavior').onchange()")
  await browser.evaluate("el('stGuideSkip').click()")
  await browser.waitFor("!el('stPaneAccounts').hidden", 2000)
  await browser.evaluate("el('stGuideSkip').click()")
  await browser.waitFor("!el('settingsDialog').open", 3000)
  const savedApp = JSON.parse(fs.readFileSync(appSetting, 'utf8'))
  assert.equal(savedApp.initialized, true)
  assert.equal(savedApp.exportDir, exportDir)
  assert.equal(savedApp.cacheDir, cacheDir)
  assert.equal(savedApp.closeBehavior, 'tray')

  const restart = () =>
    JSON.parse(
      execFileSync(process.execPath, ['app.mjs', 'list'], {
        env,
        windowsHide: true,
        cwd: path.dirname(import.meta.dirname),
        encoding: 'utf8',
      }),
    )
  assert.equal(restart()[0].zone.name, '路径测试')

  await browser.evaluate("el('settings').click()")
  await browser.waitFor("el('settingsDialog').open && el('stGuide').hidden", 3000)
  await setLog(path.join(temp, 'missing'))
  await browser.waitFor("el('stLogMsg').textContent.includes('不存在')", 3000)
  assert.equal(restart()[0].zone.name, '路径测试')
  await setLog(empty)
  await browser.waitFor("!data && el('stLogMsg').textContent.includes('已生效')", 4000)
  fs.copyFileSync(log, path.join(empty, 'Network_new.log'))
  await browser.waitFor("data && data.zone.name==='路径测试'", 4000)
  console.log('PASS 首次引导弹窗、中文路径、文件误选、导出/缓存目录持久化、错误保留、空目录换档')
} finally {
  child?.kill()
  await browser.close()
  fs.rmSync(temp, { recursive: true, force: true })
}
