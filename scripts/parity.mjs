// Compare real browser downloads against a separate workerd HTTP client.
// No page request is intercepted during offline editing or byte comparison.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

const base = process.env.APP_URL || 'http://127.0.0.1:3000'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage(
      mobile ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : {},
    )
    page.setDefaultTimeout(15000)
    const network = []
    const failures = []
    page.on('request', (request) => {
      if (request.url().startsWith('http')) network.push(request.url())
    })
    page.on('pageerror', (error) => failures.push(error.message))
    await page.addInitScript(() => {
      const revoke = URL.revokeObjectURL
      window.revocations = []
      URL.revokeObjectURL = (url) => {
        window.revocations.push(url)
        revoke(url)
      }
    })
    const ready = async () => {
      await page.waitForSelector('#download:enabled')
      await page.locator('#publication').evaluate((img) => img.decode())
    }
    const start = performance.now()
    await page.goto(base + '/playground/')
    await ready()
    console.log(
      mobile ? 'mobile viewport' : 'desktop',
      'cold navigation to PNG ms',
      Math.round(performance.now() - start),
    )
    await page.evaluate(() => document.fonts.ready)
    assert.equal(page.workers().length, 1)
    const binaries = network.filter((url) => url.endsWith('.wasm'))
    assert.equal(binaries.length, 2)
    for (const url of binaries) {
      const response = await fetch(url)
      assert.match(response.headers.get('cache-control'), /immutable/)
      const bytes = Buffer.from(await response.arrayBuffer())
      console.log('WASM raw / estimated gzip bytes', bytes.length, gzipSync(bytes).length)
    }
    const before = await page.locator('#publication').getAttribute('src')
    network.length = 0
    await page.context().setOffline(true)
    for (const title of ['First', 'Rapid', 'Café & tools']) await page.fill('#title', title)
    await page.fill('#description', 'A short description')
    await page.fill('#url', 'example.com')
    await page.selectOption('#scale', '2')
    await ready()
    assert.equal(await page.locator('#publication').evaluate((el) => el.naturalWidth), 2400)
    await page.selectOption('#scale', '1')
    await ready()
    await page.getByRole('button', { name: 'Inspect PNG metadata' }).click()
    for (const format of ['banner', 'github', 'og']) {
      const t = performance.now()
      await page.selectOption('#format', format)
      await ready()
      const elapsed = performance.now() - t
      const state = JSON.parse(await page.evaluate(() => localStorage.getItem('asset-studio-state-v1')))
      assert.equal(state.manual.title, 'Café & tools')
      const params = new URLSearchParams({
        title: state.manual.title,
        description: state.manual.description,
        url: state.manual.url,
        ...(state.format !== 'og' ? { format: state.format } : {}),
        ...(state.scale !== '1' ? { scale: state.scale } : {}),
      })
      const response = await fetch(base + '/manual?' + params)
      assert.equal(response.status, 200)
      const server = Buffer.from(await response.arrayBuffer())
      const download = page.waitForEvent('download')
      await page.click('#download')
      const png = await readFile(await (await download).path())
      assert(png.equals(server), format + ' browser and Worker PNG differ')
      const spec = JSON.parse(await page.innerText('#raw'))
      assert.equal(spec.canvas[1], png.readUInt32BE(20))
      console.log(format, 'edit to decoded PNG ms', Math.round(elapsed), 'identical bytes', png.length)
    }
    assert(await page.evaluate((url) => window.revocations.includes(url), before))
    assert.equal(page.workers().length, 1)
    assert.deepEqual(network, [])
    assert.deepEqual(failures, [])
    console.log('Offline edit HTTP requests', network.length)
    await page.close()
  }
  const page = await browser.newPage()
  await page.route('**/*.wasm', (route) => route.abort(), { times: 1 })
  await page.goto(base + '/playground/')
  await page.waitForSelector('#retry:visible')
  await page.click('#retry')
  await page.waitForSelector('#download:enabled')
  console.log('WASM startup failure recovered')
} finally {
  await browser.close()
}
