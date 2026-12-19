import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { Source } from '../source.mjs'
import { review } from '../core.mjs'
import { CdpBrowser } from '../cdp-client.mjs'
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'raidscope-test-'))
const one = path.join(temp, 'Network_1.log'),
  two = path.join(temp, 'Network_2.log')
const line = (k, sec, v) =>
  k + '|2026-01-01T00:00:' + String(sec).padStart(2, '0') + '.0000000+09:00|' + v + '|hash\r\n'
const nick = '测试甲',
  id = '10000001'
const base =
  line('01', 1, 'FF|通用场地') +
  line('11', 2, '1|' + id) +
  line('03', 2, id + '|' + nick + '|15|64|0|0||0|0|300|400|500|10000|||99|101|0|0') +
  line('260', 3, '1|0|1|0')
const buff = Buffer.from(line('26', 4, '5B|守护|20|' + id + '|a|' + id + '|a'))
let browser, child
try {
  fs.writeFileSync(one, base)
  const s = new Source(temp)
  s.read()
  assert.equal(s.engine.active.mod, 'generic')
  const cut = buff.indexOf('守') + 1
  fs.appendFileSync(one, buff.subarray(0, cut))
  s.read()
  assert.equal(s.engine.active.party[0].buffs.length, 0)
  fs.appendFileSync(one, buff.subarray(cut))
  s.read()
  assert.equal(s.engine.active.party[0].buffs[0][2], '守护')
  fs.writeFileSync(
    two,
    line('28', 5, 'Add|0|' + id + '|a|100|88|0') +
      line('33', 8, '1|8000000D|00') +
      line('260', 8, '0|0|1|0'),
  )
  fs.utimesSync(two, new Date(), new Date(Date.now() + 2000))
  s.read()
  s.read()
  assert.equal(s.engine.history.length, 1)
  const p = review(s.engine.history[0], true)
  assert.equal(p.party[0].job, '战')
  assert.ok(!JSON.stringify(p).includes(nick))
  assert.equal(p.marks.at(-1)[1][0][1], 88)
  fs.appendFileSync(
    two,
    line('01', 9, '553|妖星乱舞绝境战') + line('11', 10, '1|' + id) + line('260', 11, '1|0|1|0'),
  )
  s.read()
  assert.equal(s.engine.active.mod, 'umad')
  console.log('PASS 断行 UTF-8 / 切档 / 去重 / 匿名 / 切换副本')
  const real = process.argv.includes('--real')
  child = spawn(process.execPath, ['app.mjs', 'ui', '--quiet', ...(real ? [] : ['--source', one])], {
    cwd: path.dirname(import.meta.dirname),
    windowsHide: true,
    env: { ...process.env, RAIDSCOPE_STATE: path.join(temp, 'roles'), RAIDSCOPE_CONNECTOR_DIR: temp },
  })
  child.stderr.pipe(process.stderr)
  const url = String((await once(child.stdout, 'data'))[0]).trim()
  browser = new CdpBrowser()
  await browser.launch({ width: 1440, height: 1000, scaleFactor: 1 })
  await browser.navigate(url)
  await browser.waitFor('typeof data!=="undefined" && data && key!==""', 7000)
  await browser.waitFor("el('settingsDialog')?.open && !el('stGuide').hidden", 5000)
  await browser.evaluate("el('stClose').click()")
  await browser.waitFor("!el('settingsDialog').open", 3000)
  if (!real) {
    await browser.evaluate("el('selectInput').click()")
    assert.ok(await browser.evaluate("el('inputDialog').open"))
    const sample = fs.readFileSync(one, 'utf8').replace('通用场地', '导入样本')
    await browser.evaluate("changeInput('import',new Blob([" + JSON.stringify(sample) + ']))')
    await browser.waitFor(
      "data.zone.name==='导入样本' && el('selectInput').dataset.input.includes('导入')",
      5000,
    )
    if (process.argv.includes('--online')) {
      await browser.evaluate(
        "el('selectInput').click();reportUrl.value='https://cn.fflogs.com/reports/ExampleReport001#fight=13';el('getFights').click()",
      )
      await browser.waitFor("remoteFight.value==='13'&&!remoteFight.hidden", 25000)
      await browser.evaluate("el('openFight').click()")
      await browser.waitFor("data.origin==='fflogs'&&data.no===13&&key.includes('-13-')", 90000)
      assert.deepEqual(
        await browser.evaluate(
          '[data.phases.length,data.holes.length,data.badges.filter(b=>b.timer).length,data.events.filter(e=>e.cross).length]',
        ),
        [5, 12, 28, 3],
      )
      console.log('PASS FFLogs 整把', await browser.evaluate("el('chapters').innerText"))
    }
    await browser.evaluate("el('pulls').value='local';el('pulls').onchange()")
    await browser.waitFor(
      "data.zone.name==='通用场地'&&el('selectInput').dataset.input.includes('本地')",
      5000,
    )
    assert.equal(await browser.evaluate("el('status').textContent"), '已连接账号:0')
    await browser.evaluate("el('exportMenu').click()")
    assert.ok(await browser.evaluate("el('exportDialog').open"))
    assert.deepEqual(
      await browser.evaluate("[...document.querySelectorAll('#exportDialog .export-title')].map(n=>n.textContent)"),
      ['导出片段', '导出整场', '导出缩略图'],
    )
    await browser.evaluate("el('exportCancel').click()")
  }
  if (real) {
    await browser.evaluate("el('pulls').value='22';el('pulls').onchange()")
    await browser.waitFor('data.no===22 && key.includes("-22-")', 5000)
    assert.equal(await browser.evaluate('Object.keys(data.marks[0][1]).length'), 8)
    assert.match(await browser.evaluate('data.text'), /重复命中/)
    assert.equal(await browser.evaluate('data.towers.length'), 14)
    assert.equal(await browser.evaluate('waymarksAt(data,now).source'), '日志')
    await browser.evaluate(
      "el('wayEdit').click();el('wayMode').value='only';el('wayName').value='本地测试';el('way00').value='101.5';el('wayApply').click()",
    )
    await browser.waitFor('!wayDialog.open', 3000)
    assert.equal(await browser.evaluate('waymarksAt(data,now).marks[0][0]'), 101.5)
    assert.equal(
      await browser.evaluate(
        "(async()=>{const p=await (await fetch('pull/22')).json();return p.waymarks.groups[p.waymarks.selected].points[0][0]})()",
      ),
      101.5,
    )
    await browser.evaluate("el('wayEdit').click();el('wayMode').value='auto';el('wayApply').click()")
    await browser.waitFor('!wayDialog.open', 3000)
    assert.equal(await browser.evaluate('waymarksAt(data,now).source'), '日志')
    // P1 positions can reorder the default party before a manual drag.
    const order = await browser.evaluate('data.party.map(a=>a.number)')
    order.splice(5, 0, order.splice(7, 1)[0])
    const xy = await browser.evaluate(
      '(()=>{const r=cv.getBoundingClientRect(),s=Math.min(r.width/1380,r.height/850);return [r.left+r.width/2+300*s,r.top+r.height/2-259*s,81*s]})()',
    )
    const [x, y, step] = xy
    for (const [type, row] of [
      ['mousePressed', 7],
      ['mouseMoved', 5],
      ['mouseReleased', 5],
    ]) {
      await browser.send('Input.dispatchMouseEvent', {
        type,
        x,
        y: y + row * step,
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
      })
    }
    await browser.waitFor("data.party.map(a=>a.number).join('')==='" + order.join('') + "'", 3500)
    console.log(
      'PASS drag 8 → 6',
      await browser.evaluate("data.party.map(a=>a.role+' '+a.job).join(' ')"),
    )
  } else {
    fs.appendFileSync(one, line('25', 6, id + '|a|40000001|敌方') + line('33', 8, '1|8000000D|00'))
    await browser.waitFor('data.outcome==="团灭"')
  }
  const t = await browser.evaluate(
    "el('bar').value=500;el('bar').oninput({target:el('bar')});el('play').click();now",
  )
  await browser.waitFor('now>' + t + '+150')
  const info = await browser.evaluate(
    "el('play').click();focus=0;sync();[data.summary,el('effects').textContent.slice(0,15),cv.toDataURL().length]",
  )
  assert.ok(info[2] > 10000)
  console.log('PASS UI', info)
  const icon = await browser.evaluate('document.querySelector("link[rel=icon]").href')
  const response = await fetch(icon)
  assert.equal(response.headers.get('content-type'), 'image/x-icon')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(path.dirname(import.meta.dirname), 'assets/whathappen_icon.ico')))
  const offline = await (await fetch(url + 'export/' + await browser.evaluate('data.start'))).text()
  assert.ok(!offline.includes('assets/whathappen_icon.ico'))
  const png = offline.match(/<link rel="icon" href="(data:image\/png;base64,[^"]+)"/)
  assert.ok(png)
  assert.equal(await browser.evaluate('(async()=>{const i=new Image();i.src='+JSON.stringify(png[1])+';await i.decode();return i.width})()'),32)
  console.log('PASS desktop and standalone replay icons')
  const pointer = async (type,x,y)=>{
    const at=await browser.evaluate('canvasToClient('+x+','+y+')')
    await browser.send('Input.dispatchMouseEvent',{type,x:at.x,y:at.y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1})
  }
  await browser.evaluate('zoomButton.click()')
  await pointer('mousePressed',480,480)
  await pointer('mouseMoved',260,320)
  await pointer('mouseReleased',260,320)
  assert.ok(await browser.evaluate("mapZoom.scale>4 && !selecting && buffHits.length===0"))
  assert.ok(await browser.evaluate("seek(now-500); mapZoom.scale>4"))
  await browser.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  assert.ok(await browser.evaluate('!mapZoom && !selecting'))
  console.log('PASS 反向框选、放大后跳转、Esc 还原')
} finally {
  if (child) child.kill()
  await browser?.close()
  for (const f of [one, two]) if (fs.existsSync(f)) fs.unlinkSync(f)
  fs.rmSync(path.join(temp, 'roles'), { recursive: true, force: true })
  fs.rmdirSync(temp)
}
