import { preview } from './preview'
import { formats, parseRepository, parseOptions } from './schema'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const keys = ['owner', 'title', 'description', 'url'] as const
type Field = typeof keys[number]
type Content = Record<Field, string>
const example: Content = {
  owner: 'amansanoj',
  title: 'Repo OG Generator',
  description: 'Social images for GitHub repositories',
  url: 'og.amansanoj.com',
}
const input = (key: Field) => get<HTMLInputElement | HTMLTextAreaElement>(key)
const repo = get<HTMLInputElement>('repository')
const format = get<HTMLSelectElement>('format')
const scale = get<HTMLSelectElement>('scale')
const photo = get<HTMLImageElement>('publication')
const status = get('feedback')
const raw = get('raw')
const manual = {...example}
let overrides: Partial<Content> = {}
let source: Content | undefined
let github = false
let timer: number
let active: AbortController | undefined
let imageURL = ''
let objectURL = ''
let noticeTimer: number

function fill() {
  for (const key of keys) {
    input(key).value = github ? overrides[key] ?? source?.[key] ?? '' : manual[key]
    input(key).disabled = github && !source
  }
}

function mode(useGithub: boolean) {
  github = useGithub
  get('lookup').hidden = !github
  get('refresh').hidden = !github
  get('github').setAttribute('aria-pressed', String(github))
  get('manual').setAttribute('aria-pressed', String(!github))
  fill()
  schedule()
}

function options() {
  const params = new URLSearchParams()
  if (format.value !== 'og') params.set('format', format.value)
  if (scale.value !== '1') params.set('scale', scale.value)
  for (const key of keys) {
    const value = (github ? overrides : manual)[key]
    if (value !== undefined) params.set(key, value.replace(/[\r\n]+/g, ' '))
  }
  return params
}

// Drafts stay in this tab. Updating the fragment makes Chromium request the favicon.
const draftKey = 'repo-og-draft'
let draft = ''
try { draft = sessionStorage.getItem(draftKey) ?? '' } catch {}
function remember() {
  const params = options()
  if (github) params.set('repo', repo.value)
  draft = params.toString()
  try { sessionStorage.setItem(draftKey, draft) } catch {}
}

function restore() {
  const fragment = location.hash.slice(1)
  if (fragment.includes('=')) {
    draft = fragment
    try { sessionStorage.setItem(draftKey, draft) } catch {}
    history.replaceState(null, '', location.pathname + location.search)
  }
  const params = new URLSearchParams(draft)
  repo.value = params.get('repo') ?? ''
  format.value = Object.hasOwn(formats, params.get('format') ?? '') ? params.get('format')! : 'og'
  scale.value = /^[123]$/.test(params.get('scale') ?? '') ? params.get('scale')! : '1'
  Object.assign(manual, example)
  overrides = {}
  source = undefined
  for (const key of keys) {
    const value = params.get(key)
    if (value !== null) (params.has('repo') ? overrides : manual)[key] = value
  }
  mode(params.has('repo'))
}

function enable(ready: boolean) {
  for (const button of document.querySelectorAll<HTMLButtonElement>('.studio [data-copy], #download')) {
    button.disabled = !ready
  }
}

function schedule(delay = 0) {
  window.clearTimeout(timer)
  active?.abort()
  const controller = active = new AbortController()
  enable(false)
  status.classList.remove('error')
  status.textContent = github && !source ? 'Looking up repository…' : 'Rendering image…'
  get('retry').hidden = true
  get('file').textContent = ''
  raw.textContent = ''
  get('metrics').replaceChildren()
  if (github && !source) photo.hidden = true
  timer = window.setTimeout(() => {
    update(controller.signal).catch(error => {
      if (controller.signal.aborted) return
      photo.hidden = true
      status.classList.add('error')
      status.textContent = error instanceof TypeError ? 'Could not load the preview. Check your connection.' : error.message
      get('retry').hidden = false
    })
  }, delay)
}

async function request(url: string, signal: AbortSignal) {
  const response = await fetch(url, {signal,cache:'no-cache'})
  if (!response.ok) {
    const issue = await response.json().catch(() => null)
    throw new Error(issue?.error || 'Unable to generate this image.')
  }
  return response
}

async function update(signal: AbortSignal) {
  const name = parseRepository(repo.value)
  if (github) {
    if (!name) {
      status.textContent = 'Enter a public GitHub URL or owner/repo.'
      return
    }
    if (!source) {
      const metadata: Content = await (await request('/api/meta/' + name, signal)).json()
      signal.throwIfAborted()
      source = metadata
      fill()
      status.textContent = 'Rendering image…'
    }
  }
  if (!input('title').value.trim()) {
    photo.hidden = true
    status.textContent = 'Enter a title to render the image.'
    return
  }

  const path = new URL('/' + (github ? name : 'manual'), location.origin)
  path.search = options().toString()
  const fields = parseOptions(path.searchParams)
  const buffer = await preview({
    owner:'', title:'', description:'', url:'',
    ...(github ? source : undefined), ...fields
  })
  const blob = new Blob([buffer],{type:'image/png'})
  signal.throwIfAborted()
  const json = description(buffer)
  inspect(json)
  imageURL = path.href
  URL.revokeObjectURL(objectURL)
  photo.src = objectURL = URL.createObjectURL(blob)
  photo.alt = input('title').value + ' • ' + format.selectedOptions[0]!.text
  photo.hidden = false
  const view = new DataView(buffer)
  get('file').textContent = 'PNG   ·   ' + view.getUint32(16) + ' × ' + view.getUint32(20) + ' px   ·   ' + (blob.size/1024).toFixed(1) + ' KiB'
  status.textContent = ''
  enable(true)
}

function description(buffer: ArrayBuffer) {
  const view = new DataView(buffer)
  const decoder = new TextDecoder()
  for (let pos = 8; pos + 12 <= buffer.byteLength;) {
    const size = view.getUint32(pos)
    if (pos + 12 + size > buffer.byteLength) break
    if (view.getUint32(pos + 4) === 0x74455874) {
      const text = decoder.decode(new Uint8Array(buffer, pos + 8, size))
      if (text.startsWith('Description\0')) return text.slice(12)
    }
    pos += 12 + size
  }
  throw new Error('This response is missing the PNG construction data.')
}

function inspect(json: string) {
  const spec = JSON.parse(json)
  raw.textContent = JSON.stringify(spec, null, 2)
  function group(title: string, ...rows: string[]) {
    const list = document.createElement('dl')
    const heading = document.createElement('dt')
    heading.textContent = title
    list.append(heading)
    for (const row of rows) {
      const item = document.createElement('dd')
      item.textContent = row
      list.append(item)
    }
    get('metrics').append(list)
  }
  const { regions, artwork, typography, text } = spec
  const percent = (value:number) => (100 * value).toFixed(2) + '%'
  group('Canvas', spec.canvas.join(' × ') + ' px · ' + spec.aspectRatio,
    'Editorial ' + regions.content.width + ' px · ' + percent(regions.content.width/spec.canvas[0]),
    'Artwork ' + regions.graphic.width + ' px · ' + percent(regions.graphic.width/spec.canvas[0]))
  group('Chromatic area', artwork.areas.chromatic + ' px²',
    'Primary ' + percent(artwork.resolvedRatios.primaryShare),
    'Secondary ' + percent(artwork.resolvedRatios.secondaryShare))
  group('Typography · design pixels', typography.display + ' · ' + text.title.size + ' px',
    'Line widths ' + text.title.lineWidths.join(', '),
    ...(text.description ? ['Description ' + text.description.size + ' px'] : []),
    ...(text.url ? ['Website ' + text.url.size + ' px'] : []))
  group('Fibonacci spacing', spec.spacingScale.join(' · '), 'Design canvas ' + spec.designCanvas.join(' × '))
  group('Rectangles · origin, size, area',
    ...artwork.rectangles.map((r: {id:string,x:number,y:number,width:number,height:number,area:number}) =>
      r.id + ' (' + r.x + ', ' + r.y + ') ' + r.width + '×' + r.height + ' · ' + r.area + ' px²'))
  group('Brand colors', ...Object.entries(spec.colorsOklch).map(([key, value]) => key + ' ' + value))
}

function changed(delay = 0) {
  remember()
  schedule(delay)
}

for (const key of keys) {
  input(key).oninput = () => {
    const value = input(key).value
    if (github && source?.[key] === value) delete overrides[key]
    else (github ? overrides : manual)[key] = value
    changed(360)
  }
}
get('refresh').onclick = () => {
  source = undefined
  fill()
  schedule()
}
repo.oninput = () => {
  source = undefined
  overrides = {}
  fill()
  changed(450)
}
for (const control of [format,scale]) control.onchange = () => changed()
for (const name of ['github','manual']) {
  get(name).onclick = () => {
    if (github !== (name === 'github')) {
      mode(!github)
      remember()
    }
    if (github) repo.focus()
  }
}
get('reset').onclick = () => {
  overrides = {}
  if (!github) Object.assign(manual, example)
  fill()
  changed()
}
get('retry').onclick = () => schedule()
get('thumbnail').onchange = () => photo.classList.toggle('small', get<HTMLInputElement>('thumbnail').checked)

get('download').onclick = () => {
  const link = document.createElement('a')
  link.download = input('title').value.replace(/[^a-z0-9_-]+/gi, '-') + '-' + format.value + '.png'
  link.href = objectURL
  link.click()
}

for (const button of document.querySelectorAll<HTMLButtonElement>('.studio [data-copy]')) {
  button.onclick = async () => {
    const notice = get('notice')
    const alt = input('title').value.replace(/[^\p{L}\p{N} ._-]/gu, '')
    const choices: Record<string,string> = {
      url: imageURL,
      md: '![' + alt + '](' + imageURL + ')',
      html: '<img src="' + imageURL.replaceAll('&', '&amp;') + '" alt="' + alt + '">',
      json: raw.textContent || '',
    }
    try {
      await navigator.clipboard.writeText(choices[button.dataset.copy!]!)
      notice.textContent = 'Copied to clipboard'
    } catch {
      notice.textContent = 'Allow clipboard access to copy.'
    }
    window.clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => notice.textContent = '',2500)
  }
}
window.addEventListener('hashchange', () => {
  if (location.hash.includes('=')) restore()
})
restore()

window.addEventListener('pagehide', event => {
  if (!event.persisted) URL.revokeObjectURL(objectURL)
})
