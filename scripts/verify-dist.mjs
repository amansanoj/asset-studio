import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { dynamic } from '../src/routes.mjs'
import { parseOptions } from '../src/schema.ts'

const read = (name) => readFileSync(join('dist', name), 'utf8')
const origin = 'https://studio.amansanoj.com'
const siteBrand = 'Asset Studio'
const siteName = 'Asset Studio'
const map = read('sitemap-0.xml')
const files = readdirSync('dist', { recursive: true }).filter((file) => file.endsWith('index.html'))
const titles = new Set()
const descriptions = new Set()

function getMeta(html, attr, key) {
  const re = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="([^"]*)"`, 'i')
  const m = html.match(re)
  if (m) return m[1]
  const reRev = new RegExp(`<meta\\s+content="([^"]*)"\\s+${attr}="${key}"`, 'i')
  return html.match(reRev)?.[1]
}

function getLink(html, rel, type) {
  const typeClause = type ? `(?=[^>]*type="${type}")` : ''
  const re = new RegExp(`<link\\s+${typeClause}[^>]*rel="${rel}"[^>]*href="([^"]*)"`, 'i')
  const m = html.match(re)
  if (m) return m[1]
  const reRev = new RegExp(`<link\\s+${typeClause}[^>]*href="([^"]*)"[^>]*rel="${rel}"`, 'i')
  return html.match(reRev)?.[1]
}

for (const path of ['/robots.txt', '/favicon.svg', '/sitemap-index.xml', '/_astro/test.js', '/og-home.png', '/assets/favicon-light.svg', '/icons/asset-studio-dark-512.png', '/single', '/api/openapi.json', '/api/search.json']) {
  assert(!dynamic(path), path)
}
for (const path of ['/manual', '/org/project', '/api/config', '/api/repos', '/api/meta/org/project']) {
  assert(dynamic(path), path)
}
assert(files.length >= 9)

for (const file of files) {
  const html = read(file)
  const url = origin + '/' + file.slice(0, -10)
  const slug = file === 'index.html' ? '' : file.slice(0, -11)
  const expectedMd = origin + '/' + (slug || 'index') + '.md'

  assert(map.includes('<loc>' + url + '</loc>'), url)
  assert.equal(getLink(html, 'canonical'), url, file)
  assert.equal(getMeta(html, 'name', 'robots'), 'index, follow', file)

  const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
  assert(title && title.endsWith(' | ' + siteBrand), `Unexpected title in ${file}: ${title}`)
  assert(!titles.has(title), `Duplicate title in ${file}: ${title}`)
  titles.add(title)

  const desc = getMeta(html, 'name', 'description')
  assert(desc && !descriptions.has(desc), `Missing or duplicate description in ${file}`)
  descriptions.add(desc)
  assert.equal(getMeta(html, 'property', 'og:description'), desc, file)
  assert.equal(getMeta(html, 'name', 'twitter:description'), desc, file)
  assert.equal(getMeta(html, 'property', 'og:site_name'), siteName, file)
  assert.equal(getMeta(html, 'property', 'og:url'), url, file)
  assert.equal(getLink(html, 'alternate', 'text/plain'), origin + '/llms.txt', file)
  assert.equal(getLink(html, 'alternate', 'text/markdown'), expectedMd, file)

  for (const tag of ['property="og:image:alt"', 'name="twitter:card"', 'name="twitter:image:alt"', 'application/ld+json', 'id="nd-page"']) {
    assert(html.includes(tag), `${file} missing ${tag}`)
  }
  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i)
  const ld = JSON.parse(ldMatch[1])
  assert.equal(ld['@graph'][0]?.name, siteBrand, file)

  assert(!html.includes('fonts.googleapis.com'), file)
  assert(html.includes('/assets/favicon-light.svg') && html.includes('/assets/favicon-dark.svg'), file)
  assert(html.includes('aria-label="Open Search"'), file)
  assert(html.includes('id="fd-spacious-layout"'), file)
  assert.equal(html.includes('id="publication"'), file === 'playground/index.html', file)

  const image = new URL(getMeta(html, 'property', 'og:image'))
  assert.equal(image.origin, origin, file)
  assert.equal(getMeta(html, 'name', 'twitter:image'), image.href, file)
  const png = readFileSync(join('dist', image.pathname))
  assert.equal(png.readUInt32BE(16), 1200, file)
  assert.equal(png.readUInt32BE(20), 630, file)
  assert(png.includes('tEXtDescription'), file)

  for (const [, rawLink] of html.matchAll(/(?:href|src)="([/#][^"]*)"/g)) {
    const link = rawLink.replaceAll('&amp;', '&')
    const parsed = new URL(link, url)
    if (parsed.pathname === '/manual') {
      parseOptions(parsed.searchParams)
      continue
    }
    if (dynamic(parsed.pathname) && !existsSync(join('dist', parsed.pathname))) continue
    const target = parsed.pathname.endsWith('/') || !parsed.pathname.includes('.') ? join(parsed.pathname, 'index.html') : parsed.pathname
    assert(existsSync(join('dist', target)), `${file} broken link: ${link}`)
    if (parsed.hash) assert(read(target).includes('id="' + parsed.hash.slice(1) + '"'), `${file} broken hash: ${link}`)
  }
}

assert(read('robots.txt').includes(origin + '/sitemap-index.xml'))
assert(!existsSync(join('dist', 'llms.mdx')), 'Retired /llms.mdx/ directory must not exist')

const notFound = read('404.html')
assert.equal(getMeta(notFound, 'name', 'robots'), 'noindex, follow')
assert(!getLink(notFound, 'canonical'), '404 must not declare canonical')
assert(!getMeta(notFound, 'property', 'og:title'), '404 must not declare og:title')
assert(!getLink(notFound, 'alternate', 'text/markdown'), '404 must not declare markdown alternate')
assert.equal(getMeta(notFound, 'property', 'og:image'), origin + '/og-home.png')
assert.equal(getMeta(notFound, 'name', 'twitter:image'), origin + '/og-home.png')
assert(notFound.includes('Page not found') && notFound.includes('Back to overview') && notFound.includes('Search documentation'))

assert(read('favicon.svg') === readFileSync('node_modules/@amansanoj/brand/assets/logo.svg', 'utf8'))

const searchRaw = read('api/search.json')
assert(searchRaw.includes('Quick start'))
for (const rawSyntax of ['<Card', '<ImageParameters', '<ConstructionSpecimen', '<Publications', '<ImageActions', '<Callout', '<Steps', '<Tabs']) {
  assert(!searchRaw.includes(rawSyntax), `Raw MDX component syntax ${rawSyntax} leaked into search.json`)
}

assert(existsSync(join('dist', 'apple-touch-icon.png')), 'Missing apple-touch-icon.png')
assert(existsSync(join('dist', 'manifest.webmanifest')), 'Missing manifest.webmanifest')
for (const theme of ['dark', 'light']) {
  for (const name of [`asset-studio-${theme}-192.png`, `asset-studio-${theme}-512.png`, `asset-studio-${theme}-maskable-512.png`]) {
    assert(existsSync(join('dist', 'icons', name)), `Missing icons/${name}`)
  }
}
for (const slug of ['brand', 'asset-studio', 'portfolio', 'design-notes']) {
  for (const name of [`${slug}-dark-512.png`, `${slug}-light-512.png`, `${slug}-dark-maskable-512.png`]) {
    assert(existsSync(join('dist', 'specimens', 'icons', name)), `Missing specimens/icons/${name}`)
  }
}
assert(!readdirSync(join('dist', 'icons')).some((f) => f.includes('og-studio')), 'Retired og-studio icons remain in dist/icons')
assert(!readdirSync(join('dist', 'specimens', 'icons')).some((f) => f.includes('og-studio')), 'Retired og-studio specimen icons remain')
for (const sec of ['getting-started', 'guides', 'reference']) {
  assert(existsSync(join('dist', sec, 'llms-full.txt')), `Missing ${sec}/llms-full.txt`)
}
const llmsTxt = read('llms.txt')
assert(llmsTxt.startsWith('# Asset Studio\n'))
assert(llmsTxt.includes(origin + '/llms-full.txt'))
assert(llmsTxt.includes(origin + '/api-reference.md'))
assert(llmsTxt.includes(origin + '/application-icons.md'))
assert(llmsTxt.includes(origin + '/guides/llms-full.txt'))
assert(!llmsTxt.includes('/llms.mdx/'))

const llmsFull = read('llms-full.txt')
for (const rawSyntax of ['<Card', '<ImageParameters', '<ConstructionSpecimen', '<Publications', '<ImageActions']) {
  assert(!llmsFull.includes(rawSyntax), `Unexpanded ${rawSyntax} in llms-full.txt`)
}
assert(read('api-reference.md').startsWith('# API reference'))
assert(!read('api-reference.md').includes('<ImageParameters'))
assert(!read('design.md').includes('<ConstructionSpecimen'))

// Verify retired product names are absent from generated HTML, Markdown, JSON and text artifacts.
const retiredPattern = /repo[-_ ]og|repo-og-generator|aman sanoj repo|aman sanoj og studio|aman sanoj asset studio|\bog[-_ ]studio\b|og_studio_prod|og\.amansanoj\.com/i
for (const rel of ['llms.txt', 'llms-full.txt', 'api/search.json', 'api/openapi.json', '404.html']) {
  assert(!retiredPattern.test(read(rel)), `Retired identifier leaked into ${rel}`)
}
for (const file of files) {
  assert(!retiredPattern.test(read(file)), `Retired identifier leaked into ${file}`)
}

const spec = JSON.parse(read('api/openapi.json'))
assert.equal(spec.openapi, '3.1.0')
assert.equal(spec.info.title, 'Asset Studio')
assert(spec.paths['/manual'].get.responses['200'].content['image/png'])
console.log('Verified routes, links, metadata, search cleanliness, retired-name absence and images on', files.length, 'indexable pages')
