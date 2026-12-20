// Execute Wrangler's actual deployable modules in workerd. Only GitHub is stubbed.
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { readdirSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import assert from 'node:assert/strict'

const root = resolve('.wrangler/bundle')
const types = { '.wasm': 'CompiledWasm', '.woff': 'Data', '.svg': 'Text' }
const assets = readdirSync(root).filter((name) => types[extname(name)])
let calls = 0
const live = process.argv.includes('--live')
const worker = new Miniflare(
  convertV4MiniflareOptions({
    cf: false,
    modulesRoot: root,
    compatibilityDate: '2026-06-01',
    modules: [
      { type: 'ESModule', path: resolve(root, 'cloudflare.js') },
      ...assets.map((name) => ({
        type: types[extname(name)],
        path: resolve(root, name),
      })),
    ],
    outboundService: async (request) => {
      if (request.url === 'https://api.github.com/repos/amansanoj/brand/readme') {
        return new Response('# ![Design system](https://studio.amansanoj.com/amansanoj/brand?format=banner)\n', { status: 200 })
      }
      assert.equal(request.url, 'https://api.github.com/repos/amansanoj/brand')
      calls++
      if (live) {
        const response = await fetch(request.url, {
          redirect: 'manual',
          headers: { 'User-Agent': 'Asset-Studio' },
        })
        return Response.json(await response.json(), { status: response.status })
      }
      return Response.json({
        private: false,
        visibility: 'public',
        owner: { login: 'amansanoj' },
        name: 'brand',
        description: 'Brand',
        homepage: '',
      })
    },
  }),
)
const get = (path, origin = 'https://studio.amansanoj.com') => worker.dispatchFetch(origin + path)
try {
  for (const path of ['/api/meta/amansanoj/brand', '/api/meta/AMANsanoj/brand']) {
    const response = await get(path)
    assert.equal(response.status, 200)
    assert.equal((await response.json()).title, 'Design system')
  }
  for (const path of [
    '/amansanoj/brand',
    '/amansanoj/brand?format=banner',
    '/amansanoj/brand?format=github',
    '/manual?title=demo',
  ]) {
    const response = await get(path)
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('content-type'), 'image/png')
    const png = Buffer.from(await response.arrayBuffer())
    assert.equal(png.readUInt32BE(20), path.includes('banner') ? 400 : path.includes('github') ? 640 : 630)
  }
  assert.equal(calls, 1)
  assert.equal((await get('/manual?scale=9&title=demo')).status, 400)
  const iconPng = await get('/manual?format=icon&title=Asset%20Studio&size=512')
  assert.equal(iconPng.status, 200)
  assert.equal(iconPng.headers.get('content-type'), 'image/png')
  const iconBuf = Buffer.from(await iconPng.arrayBuffer())
  assert.equal(iconBuf.readUInt32BE(16), 512)
  assert.equal(iconBuf.readUInt32BE(20), 512)
  // Verify legacy og.amansanoj.com alias produces identical bytes via shared Cache API
  const legacyPng = await get('/manual?format=icon&title=Asset%20Studio&size=512', 'https://og.amansanoj.com')
  assert.equal(legacyPng.status, 200)
  assert(Buffer.from(await legacyPng.arrayBuffer()).equals(iconBuf))
  const iconSvg = await get('/manual?format=icon&title=Asset%20Studio&output=svg&theme=light')
  assert.equal(iconSvg.status, 200)
  assert.equal(iconSvg.headers.get('content-type'), 'image/svg+xml; charset=utf-8')
  assert.match(await iconSvg.text(), /viewBox="0 0 1024 1024"/)
  assert.equal((await get('/manual?format=icon&title=demo&output=svg&size=512')).status, 400)
  assert.equal((await get('/manual?format=icon&title=demo&scale=2')).status, 400)
  console.log('workerd API passed (publication + app icons) with one GitHub call, live =', live)
} finally {
  await worker.dispose()
}
