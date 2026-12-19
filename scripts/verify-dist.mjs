import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import {dynamic} from '../src/routes.mjs'

const read = name => readFileSync(join('dist',name),'utf8')
const origin = 'https://og.amansanoj.com'
const map = read('sitemap-0.xml')
const files = readdirSync('dist',{recursive:true}).filter(file=>file.endsWith('index.html'))
const titles = new Set()
for (const path of ['/robots.txt','/favicon.svg','/sitemap-index.xml','/_astro/test.js','/og-home.png','/assets/favicon-light.svg','/single']) assert(!dynamic(path),path)
for (const path of ['/manual','/org/project','/api/config','/api/repos','/api/meta/org/project']) assert(dynamic(path),path)
assert(files.length>=7)
for (const file of files) {
  const html = read(file)
  const url = origin+'/'+file.slice(0,-10)
  assert(map.includes('<loc>'+url+'</loc>'),url)
  assert(html.includes('rel="canonical" href="'+url+'"'),file)
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
  assert(title && !titles.has(title),file)
  titles.add(title)
  for (const tag of ['name="description"', 'property="og:image:alt"', 'name="twitter:card"', 'application/ld+json', 'id="nd-page"']) assert(html.includes(tag),tag)
  assert(!html.includes('fonts.googleapis.com'))
  assert(html.includes('/assets/favicon-light.svg') && html.includes('/assets/favicon-dark.svg'))
  assert(html.includes('aria-label="Open Search"'),file)
  assert(html.includes('id="fd-spacious-layout"'),file)
  assert.equal(html.includes('id="publication"'), file === 'playground/index.html',file)
  const image = new URL(html.match(/property="og:image" content="([^"]+)"/)[1])
  assert.equal(image.origin, origin)
  const png = readFileSync(join('dist',image.pathname))
  assert.equal(png.readUInt32BE(16),1200)
  assert.equal(png.readUInt32BE(20),630)
  assert(png.includes('tEXtDescription'))
  for (const [,link] of html.matchAll(/(?:href|src)="([/#][^"]*)"/g)) {
    const {pathname,hash} = new URL(link,url)
    if (dynamic(pathname) && !existsSync(join('dist',pathname))) continue
    const target = pathname.endsWith('/') || !pathname.includes('.') ? join(pathname,'index.html') : pathname
    assert(existsSync(join('dist',target)),link)
    if(hash) assert(read(target).includes('id="'+hash.slice(1)+'"'),link)
  }
}
assert(read('robots.txt').includes(origin+'/sitemap-index.xml'))
assert(read('404.html').includes('noindex'))
assert(read('favicon.svg')===readFileSync('node_modules/@amansanoj/brand/assets/logo.svg','utf8'))
assert(read('api/search.json').includes('Quickstart'))
assert(read('llms.mdx/api-reference.md').startsWith('# API reference'))
const spec = JSON.parse(read('api/openapi.json'))
assert.equal(spec.openapi, '3.1.0')
assert(spec.paths['/manual'].get.responses['200'].content['image/png'])
console.log('Verified routes, links, metadata and images on',files.length,'indexable pages')
