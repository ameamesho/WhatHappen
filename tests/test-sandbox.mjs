import assert from 'node:assert/strict'
import fs from 'node:fs'
import { CdpBrowser, findBrowserBinary } from '../cdp-client.mjs'

// Model the missing Windows paths in a restricted host, preserving browser discovery.
process.env.FFXIV_ANALYZER_BROWSER = findBrowserBinary()
delete process.env.APPDATA
delete process.env.LOCALAPPDATA
const browser = new CdpBrowser()
try {
  await browser.launch()
  const url = await browser.evaluate('document.createElement("canvas").toDataURL()')
  assert.match(url, /^data:image\/png;base64,iVBOR/)
  if (process.platform === 'win32') {
    for (const name of ['Local', 'Roaming'])
      assert.ok(fs.existsSync(browser.userDataDir + '/AppData/' + name))
    assert.equal(process.env.LOCALAPPDATA, undefined)
    assert.equal(process.env.APPDATA, undefined)
  }
  console.log('PASS sandbox PNG')
} finally {
  await browser.close()
}
