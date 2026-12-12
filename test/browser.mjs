/** Test the downloadable document with the browser offline and a fresh profile. */
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { backup, duplicate, json, manifest, multiline, patch, valid } from './fixtures.mjs'

const file = resolve(process.argv[2] ?? 'dist/dsh-profile-rescue.html')
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true })
const errors = []
const requests = []
const secret = 'SYNTHETIC_DO_NOT_DISPLAY'
const fake = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
try {
  const ctx = await browser.newContext({ locale: 'zh-CN', offline: true, viewport: { width: 1360, height: 920 } })
  ctx.on('request', req => { if (/^https?:/.test(req.url())) requests.push(req.url()) })
  const p = await ctx.newPage()
  p.setDefaultTimeout(10_000)
  p.on('pageerror', error => errors.push(error.message))
  p.on('console', msg => { if (msg.type() === 'error' || msg.text().includes(secret)) errors.push(msg.text()) })
  await p.goto(pathToFileURL(file).href)
  const shots = process.env.SAVE_SCREENSHOTS
  if (shots) await mkdir(shots, { recursive: true })
  async function screenshot(name) {
    if (shots) await p.screenshot({ path: resolve(shots, name + '.png'), fullPage: true })
  }
  assert.equal(await p.locator('h1').innerText(), '检查 DSH 启动配置')
  await p.click('#win')
  await screenshot('start-zh')
  await p.click('#demo')
  await p.waitForSelector('.file:nth-child(3)')
  assert.equal(await p.locator('.file button').count(), 0)
  assert.match(await p.innerText('#results'), /UTF-8 BOM/)
  await p.click('#lang')
  await p.click('#unix')
  await p.click('summary')
  assert.equal(await p.innerText('#storage-path'), '~/.dsh/storages')
  await screenshot('examples-en')
  await p.click('#reset')
  const clean = manifest.replace('sample', secret)
  const sample = JSON.stringify({ unit: { name: 'workspace', version: 2 }, tables: { workspaces: { abc: { name: secret } } } })
  await p.setInputFiles('#pick', [
    fake(json, '\ufeff' + clean), fake(patch, multiline), fake(backup, valid),
    fake(patch, duplicate), fake('workspace.json', '\ufeff' + sample),
    fake(secret + '.txt', secret), fake(json, '{"' + secret + '":bad}'),
  ])
  await p.waitForSelector('.file:nth-child(7)')
  const content = await p.innerText('body')
  assert.equal(content.includes(secret), false)
  assert.match(content, /Line 4, column/)
  assert.equal(await p.locator('.file button').count(), 4)
  const expected = [[json, clean], [patch, multiline.replace('"第一项"', '\\"第一项\\"').replace('"第二项"', '\\"第二项\\"')],
    [patch, valid], ['workspace.json', sample]]
  for (const [i, [name, copy]] of expected.entries()) {
    const waiting = p.waitForEvent('download')
    await p.locator('.file button').nth(i).click()
    const download = await waiting
    assert.equal(download.suggestedFilename(), name)
    assert.deepEqual(await readFile(await download.path()), Buffer.from(copy))
  }
  for (const width of [320, 390, 768, 1024, 1360]) {
    await p.setViewportSize({ width, height: 820 })
    for (let i = 0; i < 2; i++) {
      await p.click('#lang')
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width)
    }
  }
  await p.click('#reset')
  await p.setInputFiles('#pick', Array.from({ length: 13 }, () => fake(patch, valid)))
  assert.match(await p.innerText('#notice'), /up to 12/)
  await p.click('#reset')
  await p.evaluate(() => {
    const list = new DataTransfer()
    list.items.add(new File(['- id: foo\n  disabled: !!js globalThis.exampleExecuted = true\n'], 'cordis.patch.yml'))
    document.dispatchEvent(new DragEvent('drop', { dataTransfer: list }))
  })
  await p.waitForSelector('.file b.ok')
  assert.equal(await p.evaluate(() => globalThis.exampleExecuted), undefined)
  await p.click('#reset')
  assert.equal(await p.locator('.file').count(), 0)
  assert.equal(await p.evaluate(() => localStorage.length + sessionStorage.length), 0)
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log('Offline browser passed. Four downloads compared byte for byte, five widths, two locales, zero HTTP requests.')
} finally {
  await browser.close()
}
