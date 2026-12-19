// Run against a local Wrangler server. No live GitHub or clipboard service needed.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const base = process.env.APP_URL || 'http://127.0.0.1:3000'
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
try {
  const direct = await browser.newPage()
  for(const path of ["/manual?title=Demo","/legacy?variant=accent"]) {
    const response = await direct.goto(base+path)
    assert.equal(response.status(),200)
    assert.equal(response.headers()["content-type"],"image/png")
  }
  await direct.close()
  for (const width of [1280,375]) {
    const page = await browser.newPage({viewport:{width,height:850},permissions:['clipboard-write','clipboard-read']})
    page.setDefaultTimeout(8000)
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const ready = () => page.waitForSelector('#download:enabled')
    await page.goto(base+'/')
    await ready()
    assert.equal(await page.evaluate(()=>document.body.scrollWidth),width)
    await page.keyboard.press('Tab')
    assert(await page.locator('.skip').evaluate(el=>el===document.activeElement))
    await page.click('#theme')
    await page.fill('#title','Sample project')
    await page.selectOption('#format','github')
    await ready()
    await page.click('#inspector summary')
    assert.deepEqual(JSON.parse(await page.innerText('#raw')).canvas,[1280,640])
    for (const [key,prefix] of Object.entries({json:'{',md:'![Sample project]',url:base+'/manual',html:'<img'})) {
      await page.click('[data-copy="'+key+'"]')
      await page.waitForFunction(async start=>(await navigator.clipboard.readText()).startsWith(start),prefix)
    }
    const download = page.waitForEvent('download')
    await page.click('#download')
    const png = await readFile(await (await download).path())
    assert.equal(png.readUInt32BE(16),1280)
    await page.reload()
    await ready()
    assert.equal(await page.inputValue('#title'),'Sample project')
    assert.equal(await page.locator('html.dark').count(),0)
    const requests = []
    page.on('request', r => {if (r.url().startsWith('http')) requests.push(r.url())})
    await page.click('#github')
    const endpoint='**/api/meta/demo/test'
    await page.route(endpoint,route=>route.abort())
    await page.fill('#repository','demo/test')
    await page.waitForSelector('#retry:visible')
    await page.unroute(endpoint)
    await page.route(endpoint,route=>route.fulfill({json:{owner:'demo',title:'test',url:'',description:''}}))

    await page.click('#retry')
    await ready()
    assert.equal(await page.inputValue('#title'),'test')
    await page.fill('#title','An override')
    await page.selectOption('#format','banner')
    await ready()
    assert.deepEqual(requests,[base+'/api/meta/demo/test',base+'/api/meta/demo/test'])
    await page.click('#refresh')
    await ready()
    assert.equal(requests.length,3)
    assert.equal(await page.inputValue('#title'),'An override')
    await page.click('.mast a[href="/docs/"]')
    await page.waitForLoadState('load')
    await page.locator('#guide-search').fill('authentication')
    await page.waitForSelector('#matches a[href*=authentication]')
    await page.keyboard.press('Enter')
    await page.waitForURL('**/docs/self-hosting/**')
    assert.deepEqual(errors,[])
    console.log('Browser checks passed at',width)
    await page.close()
  }
} finally { await browser.close() }
