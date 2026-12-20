// Run against a local Wrangler server. No live GitHub or clipboard service needed.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const base = process.env.APP_URL || 'http://127.0.0.1:3000'
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
// A generic hover background used to override the selected layer's surface
// while leaving its foreground unchanged. Verify both colors after transitions.
async function checkSelection(page, button) {
  const colors = () => button.evaluate(el => {
    const style = getComputedStyle(el)
    return [style.color, style.backgroundColor]
  })
  await page.mouse.move(1, 1)
  assert.equal(await button.getAttribute('aria-pressed'), 'true')
  const selected = await colors()
  await button.hover()
  await button.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  assert.deepEqual(await colors(), selected)
  await page.mouse.move(1, 1)
  await page.keyboard.press('Tab')
  await button.focus()
  assert(await button.evaluate(el => el.matches(':focus-visible')))
  assert.deepEqual(await colors(), selected)
}

try {
  for (const theme of ['light','dark']) {
    const page = await browser.newPage({colorScheme:theme})
    await page.goto(base+'/')
    assert.equal(await page.title(),'Overview | Asset Studio')
    const icon = page.locator('[data-brand-favicon-live]')
    assert.equal(await icon.getAttribute('href'),'/assets/favicon-'+theme+'.svg')
    const other = theme === 'light' ? 'dark' : 'light'
    await page.emulateMedia({colorScheme:other})
    await page.waitForFunction(mode => document.querySelector('[data-brand-favicon-live]')?.getAttribute('href') === '/assets/favicon-'+mode+'.svg', other)
    await page.waitForFunction(mode => document.documentElement.classList.contains(mode),other)
    await page.emulateMedia({colorScheme:theme})
    await page.goto(base+'/design/')
    await checkSelection(page, page.getByRole('button',{name:'Grid',exact:true}))
    await page.goto(base+'/playground/')
    await page.waitForSelector('#download:enabled')
    await checkSelection(page, page.locator('#manual'))
    await checkSelection(page, page.locator('#view-full'))
    await page.close()
  }
  const direct = await browser.newPage()
  for(const path of ["/manual?title=Demo","/manual?title=Demo&format=banner"]) {
    const response = await direct.goto(base+path)
    assert.equal(response.status(),200)
    assert.equal(response.headers()["content-type"],"image/png")
  }
  await direct.close()
  for (const width of [1280,375]) {
    const page = await browser.newPage({viewport:{width,height:850},colorScheme:'dark',permissions:['clipboard-write','clipboard-read']})
    page.setDefaultTimeout(8000)
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const ready = () => page.waitForSelector('#download:enabled')
    await page.goto(base+'/')
    const parity = await page.evaluate(() => {
      const h1 = getComputedStyle(document.querySelector('#nd-page h1'))
      const h2 = getComputedStyle(document.querySelector('.prose h2'))
      const p = getComputedStyle(document.querySelector('.prose p'))
      const root = getComputedStyle(document.documentElement)
      return {
        h1Size: h1.fontSize, h1Weight: h1.fontWeight, h1Line: h1.lineHeight,
        h2Size: h2.fontSize, h2Weight: h2.fontWeight, h2Line: h2.lineHeight,
        pSize: p.fontSize, pLine: p.lineHeight,
        idea: root.getPropertyValue('--color-fd-idea').trim(),
      }
    })
    assert.equal(parity.h1Size, '32px')
    assert.equal(parity.h1Weight, '700')
    assert.equal(parity.h2Size, '24px')
    assert.equal(parity.h2Weight, '600')
    assert.equal(parity.pSize, '16px')
    assert.equal(parity.pLine, '26.4px')
    assert.match(parity.idea, /^oklch\((?:38\.42|76\.97)%/)
    await page.goto(base+'/formats/')
    await page.getByRole('tab',{name:'README'}).click()
    const panel = page.getByRole('tabpanel',{name:'README'})
    assert.match(await panel.innerText(), /format=banner/)
    assert.equal(await panel.locator('[download]').getAttribute('href'), '/amansanoj/asset-studio?format=banner')
    assert(await page.evaluate(()=>document.body.scrollWidth) <= width)
    await page.goto(base+'/design/')
    await page.getByLabel('Publication format geometry').selectOption('banner')
    const safe = page.getByRole('button',{name:'Safe area'})
    await safe.focus()
    await page.keyboard.press('Enter')
    await page.locator('.blueprint figcaption').getByText(/48 px down/).waitFor()
    assert.equal(await page.locator('.blueprint image').getAttribute('href'), '/specimen-banner.png')
    assert.equal(page.workers().length, 0)
    await page.goto(base+'/this-route-does-not-exist/')
    assert.equal(await page.getByRole('heading', { name: 'Page not found' }).isVisible(), true)
    assert.equal(await page.getByRole('link', { name: 'Back to overview' }).getAttribute('href'), '/')
    await page.getByRole('button', { name: 'Search documentation' }).click()
    await page.getByRole('dialog').waitFor({ state: 'visible' })
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.goto(base+'/playground/')
    await ready()
    assert(await page.evaluate(()=>document.body.scrollWidth) <= width)
    await page.locator('astro-island[ssr]').first().waitFor({state:'detached'})
    await page.keyboard.press('Tab')
    assert(await page.getByRole('link', { name: 'Skip to Content' }).evaluate(el=>el===document.activeElement))
    if (process.env.SCREENSHOT_DIR) {
      await page.screenshot({path:process.env.SCREENSHOT_DIR+'/playground-'+width+'.png',fullPage:true})
    }
    if (width < 768) {
      await page.getByRole('button',{name:'Open Sidebar'}).click()
      await page.getByRole('button',{name:'Toggle Theme'}).click()
    } else {
      await page.getByRole('button',{name:'Options'}).click()
      await page.getByRole('menuitemradio',{name:'Light'}).click()
      await page.keyboard.press('Escape')
    }
    if (width < 768) await page.locator('#nd-sidebar-mobile').getByRole('button',{name:'Close Sidebar'}).click()
    await page.waitForFunction(()=>!document.documentElement.classList.contains('dark'))
    await page.fill('#title','')
    await page.getByText('Enter a title to render the image.').waitFor()
    for (const id of ['file','metrics','raw']) assert.equal(await page.textContent('#'+id), '')
    assert(await page.isDisabled('#download'))
    await page.fill('#title','Sample project')
    await page.fill('#description','Saved description across formats')
    await page.fill('#url','example.com')
    // Verify switching to Application icon hides pub fields without losing values
    await page.selectOption('#format','icon')
    await ready()
    assert.equal(await page.locator('#description-field').isVisible(), false)
    assert.equal(await page.locator('#url-field').isVisible(), false)
    assert.equal(await page.locator('#download-bundle').isEnabled(), true)
    await page.click('#icon-view-sizes')
    await page.locator('#icon-sizes-strip').waitFor({ state: 'visible' })
    await page.click('#icon-view-square')
    await page.selectOption('#format','github')
    await ready()
    assert.equal(await page.inputValue('#description'),'Saved description across formats')
    assert.equal(await page.inputValue('#url'),'example.com')
    await ready()
    await page.getByRole('button', { name: 'Inspect PNG metadata' }).click()
    assert.deepEqual(JSON.parse(await page.innerText('#raw')).canvas,[1280,640])
    for (const [key,prefix] of Object.entries({md:'![Sample project]',heading:'# ![Sample project]',url:base+'/manual',html:'<img'})) {
      await page.selectOption('#copy-kind',key)
      await page.click('#copy-action')
      await page.waitForFunction(async start=>(await navigator.clipboard.readText()).startsWith(start),prefix)
    }
    await page.click('[data-copy="json"]')
    await page.waitForFunction(async ()=>(await navigator.clipboard.readText()).startsWith('{'))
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
    await page.route('**/api/repos?**', route => {
      const first = new URL(route.request().url()).searchParams.get('page') === '1'
      const title = first ? 'first' : 'second'
      return route.fulfill({json:{items:[{fullName:'demo/'+title,title,description:'',url:''}],hasMore:first}})
    })
    await page.fill('#repository','demo/')
    await page.waitForSelector('#repo-more')
    await page.keyboard.press('ArrowUp')
    assert.equal(await page.getAttribute('#repository','aria-activedescendant'),'repo-more')
    await page.keyboard.press('Enter')
    await page.waitForSelector('#repo-opt-1[aria-selected=true]')
    await page.keyboard.press('Enter')
    await ready()
    assert.equal(await page.inputValue('#repository'),'demo/second')
    if (width < 768) {
      await page.getByRole('button',{name:'Open Sidebar'}).click()
      const sidebar = page.locator('#nd-sidebar-mobile')
      if (!(await sidebar.getByRole('link',{name:'API reference'}).isVisible())) {
        await sidebar.getByRole('button',{name:'Reference'}).click()
      }
      await sidebar.getByRole('link',{name:'API reference'}).click()
    } else {
      const nav = page.locator('#nd-sidebar')
      if (!(await nav.getByRole('link',{name:'API reference'}).isVisible())) {
        await nav.getByRole('button',{name:'Reference'}).click()
      }
      await nav.getByRole('link',{name:'API reference'}).click()
    }
    await page.waitForURL('**/api-reference/')
    await page.getByRole('tab',{name:'Manual'}).click()
    await page.getByRole('tabpanel',{name:'Manual'}).getByText(/Field%20notes/).waitFor()
    assert((await page.request.get(base+'/api/openapi.json')).ok())
    if (process.env.SCREENSHOT_DIR) {
      await page.screenshot({path:process.env.SCREENSHOT_DIR+'/reference-'+width+'.png',fullPage:true})
    }
    await page.keyboard.press('Control+k')
    const search = page.getByRole('dialog')
    await search.locator('input').fill('authentication')
    await search.getByText('GitHub authentication',{exact:true}).click()
    await page.waitForURL('**/self-hosting/**')
    assert.deepEqual(errors,[])
    console.log('Browser checks passed at',width)
    await page.close()
  }
} finally { await browser.close() }
