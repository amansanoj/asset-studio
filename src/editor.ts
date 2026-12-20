import { buildIconBundle, previewAsset } from './preview'
import type { AnyRenderInput, AppIconLayoutSpec } from './render'
import {
  ICON_TITLE_MAX_LENGTH,
  formats,
  iconOutputs,
  iconSizes,
  iconThemes,
  iconVariants,
  parameters,
  parseOptions,
  parseRepository,
  slugifyIconName,
  validOwner,
  type AppIconOutput,
  type AppIconSize,
  type AppIconTheme,
  type AppIconVariant,
  type Format,
} from './schema'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const keys = ['title', 'description', 'url'] as const
type Field = typeof keys[number]
type Content = Record<Field, string>
type IconView = 'square' | 'rounded' | 'circle' | 'sizes'
type MetaPayload = {
  owner: string
  title: string
  description: string
  url: string
}
type RepoSummary = {
  owner: string
  title: string
  fullName: string
  description: string
  url: string
  updatedAt: string
  stars: number
}
type DiscoverPayload = {
  items: RepoSummary[]
  page: number
  perPage: number
  hasMore: boolean
  mode: 'owner' | 'search'
  query: string
}

const example: Content = {
  title: 'OG Studio',
  description: 'Generate Open Graph images, README banners, GitHub social previews and application icons from public repositories or custom content.',
  url: 'og.amansanoj.com',
}

const STORAGE_KEY = 'og-studio-state-v1'

const input = (key: Field) => get<HTMLInputElement | HTMLTextAreaElement>(key)
const repo = get<HTMLInputElement>('repository')
const format = get<HTMLSelectElement>('format')
const scale = get<HTMLSelectElement>('scale')
const iconOutputEl = get<HTMLSelectElement>('icon-output')
const iconSizeEl = get<HTMLSelectElement>('icon-size')
const copyKind = get<HTMLSelectElement>('copy-kind')
const copyAction = get<HTMLButtonElement>('copy-action')
const copyLabel = get('copy-label')
const downloadBtn = get<HTMLButtonElement>('download')
const downloadLabel = get('download-label')
const bundleBtn = get<HTMLButtonElement>('download-bundle')
const bundleLabel = get('bundle-label')
const photo = get<HTMLImageElement>('publication')
const sizesStrip = get('icon-sizes-strip')
const size64 = get<HTMLImageElement>('icon-size-64')
const size60 = get<HTMLImageElement>('icon-size-60')
const size48 = get<HTMLImageElement>('icon-size-48')
const stage = get('stage')
const stageActions = get('stage-actions')
const retryBtn = get<HTMLButtonElement>('retry')
const switchManualBtn = get<HTMLButtonElement>('switch-manual')
const status = get('feedback')
const sourceStatus = get('source-status')
const raw = get('raw')
const suggestionsEl = get('suggestions')
const fitWarning = get('fit-warning')
const fitWarningText = get('fit-warning-text')
const outputSpec = get('output-spec')

const manual: Content = { ...example }
let overrides: Partial<Content> = {}
let source: Content | undefined
let github = false
let thumb = false
let iconTheme: AppIconTheme = 'dark'
let iconVariant: AppIconVariant = 'standard'
let iconOutput: AppIconOutput = 'png'
let iconSize: AppIconSize = 1024
let iconView: IconView = 'square'
let timer: number
let discoverTimer: number
let active: AbortController | undefined
let discoverAbort: AbortController | undefined
let imageURL = ''
let objectURL = ''
let renderedFormat: Format | null = null
let renderedKey = ''
let renderedContentType = 'image/png'
let noticeTimer: number
let copyTimer: number
let jsonTimer: number
let bundleBusy = false

// In-session discovery cache so backspacing and revisiting owners costs zero extra calls.
const discoveryCache = new Map<string, { payload: DiscoverPayload; stale: boolean }>()
let suggestionItems: RepoSummary[] = []
let suggestionIndex = -1
let suggestionPage = 1
let suggestionMode: 'owner' | 'search' = 'owner'
let suggestionQuery = ''

const isIconFormat = () => format.value === 'icon'

function syncFormatUI() {
  const icon = isIconFormat()
  get('description-field').hidden = icon
  get('url-field').hidden = icon
  get('scale-field').hidden = icon
  get('pub-output-grid').classList.toggle('is-single', icon)
  get('icon-controls').hidden = !icon
  get('pub-preview-modes').hidden = icon
  get('icon-preview-modes').hidden = !icon
  get('icon-preview-note').hidden = !icon
  bundleBtn.hidden = !icon

  get('title-label').textContent = icon ? 'Product name' : 'Title'
  const titleInput = input('title') as HTMLInputElement
  titleInput.maxLength = icon ? ICON_TITLE_MAX_LENGTH : parameters.title.maxLength
  titleInput.placeholder = icon ? 'Product name' : 'Project name'

  // Adapt copy options without losing user selection when switching back.
  for (const opt of Array.from(copyKind.options)) {
    opt.hidden = icon && (opt.value === 'md' || opt.value === 'heading')
  }
  if (icon && (copyKind.value === 'md' || copyKind.value === 'heading')) {
    copyKind.value = 'url'
  }

  get('inspector-guide-link').setAttribute('href', icon ? '/application-icons/' : '/design/')
  get('inspector-guide-link').textContent = icon ? 'View application icon guide' : 'Explore the construction grid'
  get('inspector-json-heading').textContent = icon ? 'Layout specification' : 'Embedded JSON'
  downloadLabel.textContent = icon
    ? (iconOutput === 'svg' ? 'Download SVG' : 'Download PNG')
    : 'Download PNG'

  // Sync icon segmented buttons and size control.
  get('theme-dark').setAttribute('aria-pressed', String(iconTheme === 'dark'))
  get('theme-light').setAttribute('aria-pressed', String(iconTheme === 'light'))
  get('variant-standard').setAttribute('aria-pressed', String(iconVariant === 'standard'))
  get('variant-maskable').setAttribute('aria-pressed', String(iconVariant === 'maskable'))
  iconOutputEl.value = iconOutput
  iconSizeEl.value = String(iconSize)
  iconSizeEl.disabled = iconOutput === 'svg'
  get('icon-size-field').toggleAttribute('data-disabled', iconOutput === 'svg')

  for (const v of ['square', 'rounded', 'circle', 'sizes'] as const) {
    get('icon-view-' + v).setAttribute('aria-pressed', String(iconView === v))
  }

  stage.classList.toggle('format-banner', format.value === 'banner')
  stage.classList.toggle('format-github', format.value === 'github')
  stage.classList.toggle('format-icon', icon)
  stage.classList.toggle('icon-square', icon && iconView === 'square')
  stage.classList.toggle('icon-rounded', icon && iconView === 'rounded')
  stage.classList.toggle('icon-circle', icon && iconView === 'circle')
  stage.classList.toggle('thumb', !icon && thumb)

  updateOutputSpec()
  applyPreviewVisibility()
}

function applyPreviewVisibility() {
  const icon = isIconFormat()
  const hasAsset = Boolean(objectURL) && renderedFormat === (format.value as Format)
  if (!hasAsset) {
    photo.hidden = true
    sizesStrip.hidden = true
    return
  }
  if (icon && iconView === 'sizes') {
    photo.hidden = true
    sizesStrip.hidden = false
  } else {
    sizesStrip.hidden = true
    photo.hidden = false
  }
}

function updateOutputSpec() {
  if (isIconFormat()) {
    const dims = iconOutput === 'svg' ? 'SVG · 1024 viewBox' : `${iconSize} × ${iconSize} px`
    outputSpec.textContent = `${dims} · ${iconVariant}`
    return
  }
  const f = formats[format.value as Format] ?? formats.og
  const s = Number(scale.value) || 1
  outputSpec.textContent = `${Math.round(f.width * s)} × ${Math.round(f.height * s)} px`
}

function updatePreviewMode(isThumb: boolean) {
  thumb = isThumb
  stage.classList.toggle('thumb', !isIconFormat() && thumb)
  get('view-full').setAttribute('aria-pressed', String(!thumb))
  get('view-thumb').setAttribute('aria-pressed', String(thumb))
}

function updateIconView(next: IconView) {
  iconView = next
  for (const v of ['square', 'rounded', 'circle', 'sizes'] as const) {
    get('icon-view-' + v).setAttribute('aria-pressed', String(iconView === v))
  }
  stage.classList.toggle('icon-square', isIconFormat() && iconView === 'square')
  stage.classList.toggle('icon-rounded', isIconFormat() && iconView === 'rounded')
  stage.classList.toggle('icon-circle', isIconFormat() && iconView === 'circle')
  applyPreviewVisibility()
  remember()
}

function updateBadges() {
  for (const key of keys) {
    const badge = document.querySelector<HTMLElement>(`[data-override="${key}"]`)
    if (badge) badge.hidden = !(github && source && overrides[key] !== undefined && overrides[key] !== source[key])
  }
}

function setSourceStatus(text: string, kind: '' | 'stale' | 'error' = '') {
  sourceStatus.textContent = text
  sourceStatus.classList.remove('stale', 'error')
  if (kind) sourceStatus.classList.add(kind)
}

function fill() {
  for (const key of keys) {
    input(key).value = github ? overrides[key] ?? source?.[key] ?? '' : manual[key]
    input(key).disabled = github && !source
  }
  updateBadges()
}

function closeSuggestions() {
  suggestionsEl.hidden = true
  repo.setAttribute('aria-expanded', 'false')
  repo.removeAttribute('aria-activedescendant')
  suggestionIndex = -1
}

function renderSuggestions(
  items: RepoSummary[],
  opts: { loading?: boolean; message?: string; hasMore?: boolean } = {},
) {
  suggestionItems = items
  suggestionIndex = -1
  suggestionsEl.replaceChildren()
  if (opts.loading) {
    const el = document.createElement('div')
    el.className = 'suggestion-meta'
    el.textContent = 'Searching public repositories…'
    suggestionsEl.append(el)
    suggestionsEl.hidden = false
    repo.setAttribute('aria-expanded', 'true')
    return
  }
  if (opts.message) {
    const el = document.createElement('div')
    el.className = 'suggestion-meta'
    el.textContent = opts.message
    suggestionsEl.append(el)
    suggestionsEl.hidden = false
    repo.setAttribute('aria-expanded', 'true')
    return
  }
  if (!items.length) {
    const el = document.createElement('div')
    el.className = 'suggestion-meta'
    el.textContent = 'No public repositories found.'
    suggestionsEl.append(el)
    suggestionsEl.hidden = false
    repo.setAttribute('aria-expanded', 'true')
    return
  }
  items.forEach((item, idx) => {
    const option = document.createElement('button')
    option.type = 'button'
    option.className = 'suggestion'
    option.id = 'repo-opt-' + idx
    option.setAttribute('role', 'option')
    option.setAttribute('aria-selected', 'false')
    const title = document.createElement('span')
    title.className = 'suggestion-title'
    title.textContent = item.fullName
    option.append(title)
    if (item.description) {
      const desc = document.createElement('span')
      desc.className = 'suggestion-desc'
      desc.textContent = item.description
      option.append(desc)
    }
    option.onclick = () => selectSuggestion(item)
    suggestionsEl.append(option)
  })
  if (opts.hasMore) {
    const more = document.createElement('button')
    more.type = 'button'
    more.tabIndex = -1
    more.id = 'repo-more'
    more.setAttribute('role', 'option')
    more.setAttribute('aria-selected', 'false')
    more.className = 'suggestion suggestion-more'
    more.textContent = 'Load more repositories'
    more.onclick = async () => {
      const start = suggestionItems.length
      more.disabled = true
      more.textContent = 'Loading repositories…'
      await loadDiscovery(suggestionMode, suggestionQuery, suggestionPage + 1, true)
      if (!suggestionsEl.hidden && suggestionItems.length > start) highlightSuggestion(start)
    }
    suggestionsEl.append(more)
  }
  suggestionsEl.hidden = false
  repo.setAttribute('aria-expanded', 'true')
}

function highlightSuggestion(index: number) {
  const options = suggestionsEl.querySelectorAll<HTMLElement>('.suggestion')
  if (!options.length) return
  suggestionIndex = (index + options.length) % options.length
  options.forEach((el, idx) => {
    const activeOpt = idx === suggestionIndex
    el.setAttribute('aria-selected', String(activeOpt))
    if (activeOpt) {
      repo.setAttribute('aria-activedescendant', el.id)
      el.scrollIntoView({ block: 'nearest' })
    }
  })
}

function selectSuggestion(item: RepoSummary) {
  repo.value = item.fullName
  overrides = {}
  source = {
    title: item.title,
    description: item.description,
    url: item.url,
  }
  setSourceStatus(`Loaded ${item.fullName} from public repository list.`)
  closeSuggestions()
  fill()
  remember()
  schedule(0)
}

async function loadDiscovery(mode: 'owner' | 'search', query: string, page = 1, append = false, filterPrefix = '') {
  discoverAbort?.abort()
  const key = `${mode}:${query.toLowerCase()}:${page}`
  const cached = discoveryCache.get(key)
  if (cached) {
    suggestionMode = mode
    suggestionQuery = query
    suggestionPage = page
    const merged = append ? [...suggestionItems, ...cached.payload.items] : cached.payload.items
    const filtered = filterPrefix
      ? merged.filter((r) => r.title.toLowerCase().includes(filterPrefix.toLowerCase()))
      : merged
    renderSuggestions(filtered, { hasMore: cached.payload.hasMore && !filterPrefix })
    if (cached.stale) setSourceStatus('Showing cached repository list while GitHub recovers.', 'stale')
    return
  }

  const controller = discoverAbort = new AbortController()
  if (!append) renderSuggestions([], { loading: true })
  const params = new URLSearchParams({
    ...(mode === 'owner' ? { owner: query } : { q: query }),
    page: String(page),
    per_page: '20',
  })
  try {
    const response = await fetch('/api/repos?' + params.toString(), {
      signal: controller.signal,
      cache: 'no-cache',
    })
    const stale = response.headers.get('x-og-cache') === 'stale'
    if (!response.ok) {
      const issue = await response.json().catch(() => null)
      renderSuggestions([], { message: issue?.error || 'Could not load repositories.' })
      if (issue?.code === 'rate_limited') setSourceStatus(issue.error, 'error')
      return
    }
    const payload: DiscoverPayload = await response.json()
    controller.signal.throwIfAborted()
    discoveryCache.set(key, { payload, stale })
    suggestionMode = mode
    suggestionQuery = query
    suggestionPage = page
    const merged = append ? [...suggestionItems, ...payload.items] : payload.items
    const filtered = filterPrefix
      ? merged.filter((r) => r.title.toLowerCase().includes(filterPrefix.toLowerCase()))
      : merged
    renderSuggestions(filtered, { hasMore: payload.hasMore && !filterPrefix })
    if (stale) setSourceStatus('Showing cached repository list while GitHub recovers.', 'stale')
  } catch {
    if (controller.signal.aborted) return
    renderSuggestions([], { message: 'Could not reach GitHub. Enter owner/repo directly.' })
  }
}

function triggerDiscovery(forceOwner = false) {
  window.clearTimeout(discoverTimer)
  const rawVal = repo.value.trim()
  if (!rawVal || /^https?:\/\//i.test(rawVal)) {
    closeSuggestions()
    return
  }
  const slash = rawVal.indexOf('/')
  if (slash > 0) {
    const ownerPart = rawVal.slice(0, slash)
    const repoFilter = rawVal.slice(slash + 1)
    if (!validOwner(ownerPart) || repoFilter.includes('/')) {
      closeSuggestions()
      return
    }
    const cached = discoveryCache.get(`owner:${ownerPart.toLowerCase()}:1`)
    if (cached) {
      const filtered = repoFilter
        ? cached.payload.items.filter((r) => r.title.toLowerCase().includes(repoFilter.toLowerCase()))
        : cached.payload.items
      suggestionMode = 'owner'
      suggestionQuery = ownerPart
      suggestionPage = 1
      renderSuggestions(filtered, { hasMore: cached.payload.hasMore && !repoFilter })
      return
    }
    if (repoFilter.length > 0 && !forceOwner) {
      closeSuggestions()
      return
    }
    discoverTimer = window.setTimeout(() => {
      void loadDiscovery('owner', ownerPart, 1, false, repoFilter)
    }, 280)
    return
  }
  if (rawVal.length >= 2) {
    discoverTimer = window.setTimeout(() => {
      void loadDiscovery('search', rawVal, 1, false)
    }, 380)
  } else {
    closeSuggestions()
  }
}

function mode(useGithub: boolean) {
  github = useGithub
  get('lookup').hidden = !github
  get('refresh').hidden = !github
  get('github').setAttribute('aria-pressed', String(github))
  get('manual').setAttribute('aria-pressed', String(!github))
  if (!github) {
    closeSuggestions()
    setSourceStatus('')
  }
  fill()
  schedule()
}

function options() {
  const params = new URLSearchParams()
  if (isIconFormat()) {
    params.set('format', 'icon')
    if (iconTheme !== 'dark') params.set('theme', iconTheme)
    if (iconVariant !== 'standard') params.set('variant', iconVariant)
    if (iconOutput !== 'png') params.set('output', iconOutput)
    const defaultSize: AppIconSize = iconVariant === 'maskable' ? 512 : 1024
    if (iconOutput === 'png' && iconSize !== defaultSize) params.set('size', String(iconSize))
    const titleVal = (github ? overrides.title : manual.title)
    if (titleVal !== undefined) params.set('title', titleVal.replace(/[\r\n]+/g, ' '))
    return params
  }
  if (format.value !== 'og') params.set('format', format.value)
  if (scale.value !== '1') params.set('scale', scale.value)
  for (const key of keys) {
    const value = (github ? overrides : manual)[key]
    if (value !== undefined) params.set(key, value.replace(/[\r\n]+/g, ' '))
  }
  return params
}

function remember() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 1,
      mode: github ? 'github' : 'manual',
      repo: repo.value,
      manual,
      overrides,
      format: format.value,
      scale: scale.value,
      thumb,
      copyKind: copyKind.value,
      iconTheme,
      iconVariant,
      iconOutput,
      iconSize,
      iconView,
    }))
  } catch {}
}

function restore() {
  const fragment = location.hash.slice(1)
  if (fragment.includes('=')) {
    const params = new URLSearchParams(fragment)
    repo.value = params.get('repo') ?? ''
    format.value = Object.hasOwn(formats, params.get('format') ?? '') ? params.get('format')! : 'og'
    scale.value = /^[123]$/.test(params.get('scale') ?? '') ? params.get('scale')! : '1'
    if (iconThemes.includes(params.get('theme') as AppIconTheme)) iconTheme = params.get('theme') as AppIconTheme
    if (iconVariants.includes(params.get('variant') as AppIconVariant)) iconVariant = params.get('variant') as AppIconVariant
    if (iconOutputs.includes(params.get('output') as AppIconOutput)) iconOutput = params.get('output') as AppIconOutput
    const rawSize = Number(params.get('size'))
    if (iconSizes.includes(rawSize as AppIconSize)) iconSize = rawSize as AppIconSize
    Object.assign(manual, example)
    overrides = {}
    source = undefined
    for (const key of keys) {
      const value = params.get(key)
      if (value !== null) (params.has('repo') ? overrides : manual)[key] = value
    }
    updatePreviewMode(false)
    syncFormatUI()
    mode(params.has('repo'))
    remember()
    history.replaceState(null, '', location.pathname + location.search)
    return
  }

  let restored = false
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      const state = JSON.parse(saved)
      if (state && state.version === 1) {
        repo.value = typeof state.repo === 'string' ? state.repo : ''
        format.value = Object.hasOwn(formats, state.format ?? '') ? state.format : 'og'
        scale.value = /^[123]$/.test(String(state.scale ?? '')) ? String(state.scale) : '1'
        if (state.copyKind && ['url', 'md', 'heading', 'html'].includes(state.copyKind)) {
          copyKind.value = state.copyKind
        }
        if (iconThemes.includes(state.iconTheme)) iconTheme = state.iconTheme
        if (iconVariants.includes(state.iconVariant)) iconVariant = state.iconVariant
        if (iconOutputs.includes(state.iconOutput)) iconOutput = state.iconOutput
        if (iconSizes.includes(state.iconSize)) iconSize = state.iconSize
        if (['square', 'rounded', 'circle', 'sizes'].includes(state.iconView)) iconView = state.iconView
        Object.assign(manual, example)
        if (state.manual && typeof state.manual === 'object') {
          for (const key of keys) {
            if (typeof state.manual[key] === 'string') manual[key] = state.manual[key]
          }
        }
        overrides = {}
        if (state.overrides && typeof state.overrides === 'object') {
          for (const key of keys) {
            if (typeof state.overrides[key] === 'string') overrides[key] = state.overrides[key]
          }
        }
        updatePreviewMode(Boolean(state.thumb))
        source = undefined
        syncFormatUI()
        mode(state.mode === 'github')
        restored = true
      }
    }
  } catch {}

  if (!restored) {
    Object.assign(manual, example)
    overrides = {}
    source = undefined
    repo.value = ''
    format.value = 'og'
    scale.value = '1'
    updatePreviewMode(false)
    syncFormatUI()
    mode(false)
  }
}

function enableExport(ready: boolean) {
  downloadBtn.disabled = !ready
  bundleBtn.disabled = !ready || bundleBusy
  const jsonBtn = document.querySelector<HTMLButtonElement>('[data-copy="json"]')
  if (jsonBtn) jsonBtn.disabled = !ready
}

function enableCopy(ready: boolean) {
  copyAction.disabled = !ready
}

function clearPreview() {
  photo.hidden = true
  sizesStrip.hidden = true
  renderedFormat = null
  renderedKey = ''
  get('file').textContent = ''
  fitWarning.hidden = true
  raw.textContent = ''
  get('metrics').replaceChildren()
}

function currentImageURL(): string | null {
  const titleVal = input('title').value.trim()
  if (!titleVal) return null
  if (isIconFormat() && titleVal.length > ICON_TITLE_MAX_LENGTH) return null
  const name = parseRepository(repo.value)
  if (github && !name) return null
  const target = new URL('/' + (github ? name : 'manual'), location.origin)
  target.search = options().toString()
  return target.href
}

function schedule(delay = 0) {
  window.clearTimeout(timer)
  active?.abort()
  const controller = active = new AbortController()
  const nextFormat = format.value as Format
  const sameFormatVisible = renderedFormat === nextFormat && Boolean(objectURL)

  // Never allow stale asset bytes to be downloaded or inspected as JSON while updating.
  enableExport(false)
  const pendingUrl = currentImageURL()
  if (pendingUrl) imageURL = pendingUrl
  enableCopy(Boolean(pendingUrl))

  status.classList.remove('error')
  status.textContent = github && !source
    ? 'Looking up repository…'
    : sameFormatVisible ? 'Updating…' : 'Rendering image…'
  stage.classList.toggle('is-updating', sameFormatVisible)
  if (!sameFormatVisible) {
    clearPreview()
  }
  stageActions.hidden = true
  retryBtn.hidden = true
  switchManualBtn.hidden = true
  timer = window.setTimeout(() => {
    update(controller.signal).catch((error) => {
      if (controller.signal.aborted) return
      stage.classList.remove('is-updating')
      clearPreview()
      enableExport(false)
      status.classList.add('error')
      status.textContent = error instanceof TypeError
        ? 'Could not load the preview. Check your connection.'
        : error.message
      stageActions.hidden = false
      retryBtn.hidden = false
      switchManualBtn.hidden = !github
    })
  }, delay)
}

async function request(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, cache: 'no-cache' })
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
      stage.classList.remove('is-updating')
      clearPreview()
      enableCopy(false)
      status.textContent = repo.value.trim().endsWith('/')
        ? 'Select a repository from the list.'
        : 'Enter a public GitHub URL or owner/repo.'
      return
    }
    if (!source) {
      const response = await request('/api/meta/' + name, signal)
      const cacheHeader = response.headers.get('x-og-cache')
      const metadata: MetaPayload = await response.json()
      signal.throwIfAborted()
      source = {
        title: metadata.title,
        description: metadata.description,
        url: metadata.url,
      }
      fill()
      if (cacheHeader === 'stale') {
        setSourceStatus('Showing cached repository metadata while GitHub recovers.', 'stale')
      } else {
        setSourceStatus('')
      }
      status.textContent = 'Rendering image…'
    }
  }
  const titleVal = input('title').value.trim()
  if (!titleVal) {
    stage.classList.remove('is-updating')
    clearPreview()
    enableCopy(false)
    status.textContent = 'Enter a title to render the image.'
    return
  }
  if (isIconFormat() && titleVal.length > ICON_TITLE_MAX_LENGTH) {
    stage.classList.remove('is-updating')
    clearPreview()
    enableCopy(false)
    status.classList.add('error')
    status.textContent = `Product name must be ${ICON_TITLE_MAX_LENGTH} characters or fewer for application icons.`
    return
  }

  const path = new URL('/' + (github ? name : 'manual'), location.origin)
  path.search = options().toString()
  imageURL = path.href
  enableCopy(true)
  const fields = parseOptions(path.searchParams)
  const renderInput: AnyRenderInput = fields.format === 'icon'
    ? {
        format: 'icon',
        title: fields.title ?? source?.title ?? titleVal,
        theme: fields.theme,
        variant: fields.variant,
        output: fields.output,
        size: fields.size,
      }
    : {
        title: '',
        description: '',
        url: '',
        ...(github ? source : undefined),
        ...fields,
      }
  const nextKey = JSON.stringify(renderInput)
  if (nextKey === renderedKey && objectURL && renderedFormat === fields.format) {
    stage.classList.remove('is-updating')
    status.textContent = ''
    applyPreviewVisibility()
    enableExport(true)
    return
  }

  const result = await previewAsset(renderInput)
  signal.throwIfAborted()
  const blob = new Blob([result.bytes], { type: result.contentType })
  const nextObjectURL = URL.createObjectURL(blob)
  // Decode offscreen so the swap is atomic with zero blank frame flash.
  const loader = new Image()
  loader.src = nextObjectURL
  try {
    await loader.decode()
  } catch {
    URL.revokeObjectURL(nextObjectURL)
    throw new Error('Could not display the image. Try rendering again.')
  }
  if (signal.aborted) {
    URL.revokeObjectURL(nextObjectURL)
    return
  }

  get('metrics').replaceChildren()
  if (fields.format === 'icon' && result.spec) {
    inspectIcon(result.spec)
  } else {
    inspect(readDescriptionChunk(result.bytes))
  }

  const previousURL = objectURL
  objectURL = nextObjectURL
  renderedContentType = result.contentType
  renderedFormat = fields.format
  renderedKey = nextKey
  photo.src = nextObjectURL
  photo.alt = titleVal + ' • ' + format.selectedOptions[0]!.text
  size64.src = size60.src = size48.src = nextObjectURL
  size64.alt = `${titleVal} at 64 pixels`
  size60.alt = `${titleVal} at 60 pixels`
  size48.alt = `${titleVal} at 48 pixels`
  if (previousURL) URL.revokeObjectURL(previousURL)

  stage.classList.remove('is-updating')
  applyPreviewVisibility()

  if (fields.format === 'icon') {
    const ext = fields.output === 'svg' ? 'SVG' : 'PNG'
    const dims = fields.output === 'svg' ? '1024 viewBox' : `${fields.size} × ${fields.size} px`
    get('file').textContent = `${ext} · ${dims} · ${(blob.size / 1024).toFixed(1)} KiB`
  } else {
    const view = new DataView(result.bytes)
    get('file').textContent = 'PNG · ' + view.getUint32(16) + ' × ' + view.getUint32(20) + ' px · ' + (blob.size / 1024).toFixed(1) + ' KiB'
  }
  status.textContent = ''
  enableExport(true)
}

function readDescriptionChunk(buffer: ArrayBuffer) {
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

function groupMetrics(title: string, ...rows: string[]) {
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

function inspectIcon(spec: AppIconLayoutSpec) {
  raw.textContent = JSON.stringify(spec, null, 2)
  if (spec.text.usedFallbackTier) {
    fitWarningText.textContent = `Fallback title size used: ${spec.text.size} px (canonical 208 px)`
    fitWarning.hidden = false
  } else {
    fitWarning.hidden = true
  }
  groupMetrics('Canvas',
    spec.canvas.join(' × ') + (spec.output === 'svg' ? ' viewBox' : ' px'),
    'Grid ' + spec.grid,
    'Theme ' + spec.theme + ' · ' + spec.variant)
  groupMetrics('Layout box',
    'Inset ' + spec.layoutBox.inset + ' px',
    spec.layoutBox.width + ' × ' + spec.layoutBox.height + ' px')
  groupMetrics('AS monogram',
    spec.monogram.width + ' × ' + spec.monogram.height + ' px',
    'Origin (' + spec.monogram.x + ', ' + spec.monogram.y + ')')
  groupMetrics('Typography',
    spec.text.fontFamily + ' ' + spec.text.fontWeight + ' · ' + spec.text.size + ' px',
    'Lines: ' + spec.text.lines.join(' / '),
    'Widths: ' + spec.text.lineWidths.join(', '))
  if (spec.maskableTransform) {
    groupMetrics('Maskable safe zone',
      'Scale ' + spec.maskableTransform.scale,
      'Shift (' + spec.maskableTransform.offsetX + ', ' + spec.maskableTransform.offsetY + ')',
      'Safe circle r = ' + spec.maskableTransform.safeCircleRadius + ' px')
  }
  groupMetrics('Colors',
    'background ' + spec.colors.background,
    'monogram ' + spec.colors.monogram,
    'title ' + spec.colors.title)
}

function inspect(json: string) {
  const spec = JSON.parse(json)
  raw.textContent = JSON.stringify(spec, null, 2)

  const truncatedFields: string[] = []
  if (spec.text?.title?.truncated) truncatedFields.push('title')
  if (spec.text?.description?.truncated) truncatedFields.push('description')
  if (spec.text?.url?.truncated) truncatedFields.push('website')
  if (truncatedFields.length) {
    fitWarningText.textContent = `Truncated: ${truncatedFields.join(', ')}`
    fitWarning.hidden = false
  } else {
    fitWarning.hidden = true
  }

  const { regions, artwork, typography, text } = spec
  const percent = (value: number) => (100 * value).toFixed(2) + '%'
  groupMetrics('Canvas', spec.canvas.join(' × ') + ' px · ' + spec.aspectRatio,
    'Editorial ' + regions.content.width + ' px · ' + percent(regions.content.width / spec.canvas[0]),
    'Artwork ' + regions.graphic.width + ' px · ' + percent(regions.graphic.width / spec.canvas[0]))
  groupMetrics('Chromatic area', artwork.areas.chromatic + ' px²',
    'Primary ' + percent(artwork.resolvedRatios.primaryShare),
    'Secondary ' + percent(artwork.resolvedRatios.secondaryShare))
  groupMetrics('Typography · design pixels',
    typography.display + ' · ' + text.title.size + ' px' + (text.title.truncated ? ' (truncated)' : ''),
    'Line widths ' + text.title.lineWidths.join(', '),
    ...(text.description ? ['Description ' + text.description.size + ' px · ' + text.description.lines.length + ' line(s)' + (text.description.truncated ? ' (truncated)' : '')] : []),
    ...(text.url ? ['Website ' + text.url.size + ' px' + (text.url.truncated ? ' (truncated)' : '')] : []))
  groupMetrics('Fibonacci spacing', spec.spacingScale.join(' · '), 'Design canvas ' + spec.designCanvas.join(' × '))
  groupMetrics('Rectangles · origin, size, area',
    ...artwork.rectangles.map((r: { id: string; x: number; y: number; width: number; height: number; area: number }) =>
      r.id + ' (' + r.x + ', ' + r.y + ') ' + r.width + '×' + r.height + ' · ' + r.area + ' px²'))
  groupMetrics('Brand colors', ...Object.entries(spec.colorsOklch).map(([key, value]) => key + ' ' + value))
}

function changed(delay = 0) {
  updateBadges()
  remember()
  schedule(delay)
}

function showNotice(text: string) {
  const notice = get('notice')
  notice.textContent = text
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => { notice.textContent = '' }, 2500)
}

for (const key of keys) {
  input(key).oninput = () => {
    const value = input(key).value
    if (github && source?.[key] === value) delete overrides[key]
    else (github ? overrides : manual)[key] = value
    changed(280)
  }
}

get('refresh').onclick = () => {
  source = undefined
  setSourceStatus('')
  fill()
  schedule(0)
}

repo.oninput = () => {
  source = undefined
  overrides = {}
  setSourceStatus('')
  fill()
  triggerDiscovery()
  changed(420)
}

repo.onkeydown = (event) => {
  if (event.key === 'Escape') {
    closeSuggestions()
    return
  }
  if (suggestionsEl.hidden) {
    if (event.key === 'ArrowDown' && repo.value.trim()) {
      triggerDiscovery(true)
    }
    return
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    highlightSuggestion(suggestionIndex + 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    highlightSuggestion(suggestionIndex < 0 ? -1 : suggestionIndex - 1)
  } else if (event.key === 'Enter' && suggestionIndex >= 0) {
    event.preventDefault()
    suggestionsEl.querySelector<HTMLButtonElement>('[aria-selected=true]')?.click()
  }
}

suggestionsEl.onmousedown = event => event.preventDefault()
repo.onblur = closeSuggestions

for (const control of [format, scale]) {
  control.onchange = () => {
    syncFormatUI()
    changed(0)
  }
}

iconOutputEl.onchange = () => {
  iconOutput = iconOutputEl.value as AppIconOutput
  syncFormatUI()
  changed(0)
}

iconSizeEl.onchange = () => {
  iconSize = Number(iconSizeEl.value) as AppIconSize
  updateOutputSpec()
  changed(0)
}

for (const t of iconThemes) {
  get('theme-' + t).onclick = () => {
    if (iconTheme !== t) {
      iconTheme = t
      syncFormatUI()
      changed(0)
    }
  }
}

for (const v of iconVariants) {
  get('variant-' + v).onclick = () => {
    if (iconVariant !== v) {
      iconVariant = v
      iconSize = v === 'maskable' ? 512 : 1024
      syncFormatUI()
      changed(0)
    }
  }
}

for (const v of ['square', 'rounded', 'circle', 'sizes'] as const) {
  get('icon-view-' + v).onclick = () => updateIconView(v)
}

copyKind.onchange = () => remember()

for (const name of ['github', 'manual']) {
  get(name).onclick = () => {
    if (github !== (name === 'github')) {
      mode(!github)
      remember()
    }
    if (github) repo.focus()
  }
}

get('view-full').onclick = () => {
  if (thumb) {
    updatePreviewMode(false)
    remember()
  }
}
get('view-thumb').onclick = () => {
  if (!thumb) {
    updatePreviewMode(true)
    remember()
  }
}

get('reset').onclick = () => {
  overrides = {}
  if (!github) Object.assign(manual, example)
  if (isIconFormat()) {
    iconTheme = 'dark'
    iconVariant = 'standard'
    iconOutput = 'png'
    iconSize = 1024
    iconView = 'square'
  }
  syncFormatUI()
  fill()
  changed(0)
}

retryBtn.onclick = () => schedule(0)
switchManualBtn.onclick = () => {
  for (const key of keys) manual[key] = input(key).value || example[key]
  mode(false)
  remember()
}

downloadBtn.onclick = () => {
  const link = document.createElement('a')
  const slug = slugifyIconName(input('title').value)
  if (isIconFormat()) {
    const ext = renderedContentType.includes('svg') ? 'svg' : 'png'
    const suffix = iconVariant === 'maskable' ? '-maskable' : ''
    const sizePart = ext === 'svg' ? '' : `-${iconSize}`
    link.download = `${slug}-${iconTheme}${suffix}${sizePart}.${ext}`
  } else {
    link.download = `${slug}-${format.value}.png`
  }
  link.href = objectURL
  link.click()
  showNotice(renderedContentType.includes('svg') ? 'Downloaded SVG' : 'Downloaded PNG')
}

bundleBtn.onclick = async () => {
  const titleVal = input('title').value.trim()
  if (!titleVal || bundleBusy) return
  bundleBusy = true
  bundleBtn.disabled = true
  bundleLabel.textContent = 'Building bundle…'
  try {
    const { zip, slug } = await buildIconBundle(titleVal)
    const blob = new Blob([zip], { type: 'application/zip' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.download = `${slug}-app-icons.zip`
    link.href = url
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    showNotice('Downloaded app icon bundle (.zip)')
  } catch (error) {
    showNotice(error instanceof Error ? error.message : 'Could not build bundle.')
  } finally {
    bundleBusy = false
    bundleLabel.textContent = 'Download bundle (.zip)'
    bundleBtn.disabled = downloadBtn.disabled
  }
}

async function copySelected(kind: string) {
  const alt = input('title').value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const markdown = '![' + alt.replace(/[\\[\]]/g, '\\$&') + '](' + imageURL + ')'
  const iconHtml = iconSize === 180 && iconOutput === 'png' && iconVariant === 'standard'
    ? '<link rel="apple-touch-icon" sizes="180x180" href="' + imageURL.replaceAll('&', '&amp;') + '">'
    : '<img src="' + imageURL.replaceAll('&', '&amp;') + '" alt="' + alt.replaceAll('"', '&quot;') + '">'
  const choices: Record<string, string> = {
    url: imageURL,
    md: markdown,
    heading: '# ' + markdown,
    html: isIconFormat() ? iconHtml : '<img src="' + imageURL.replaceAll('&', '&amp;') + '" alt="' + alt.replaceAll('"', '&quot;') + '">',
    json: raw.textContent || '',
  }
  try {
    await navigator.clipboard.writeText(choices[kind] ?? '')
    showNotice(kind === 'json' ? 'Copied layout specification' : 'Copied ' + copyKind.selectedOptions[0]!.text)
    if (kind === 'json') {
      const label = get('json-label')
      label.textContent = 'Copied'
      window.clearTimeout(jsonTimer)
      jsonTimer = window.setTimeout(() => { label.textContent = 'Copy JSON' }, 1800)
    } else {
      copyLabel.textContent = 'Copied'
      window.clearTimeout(copyTimer)
      copyTimer = window.setTimeout(() => { copyLabel.textContent = 'Copy' }, 1800)
    }
  } catch {
    showNotice('Allow clipboard access to copy.')
  }
}

copyAction.onclick = () => void copySelected(copyKind.value)
const jsonCopyBtn = document.querySelector<HTMLButtonElement>('[data-copy="json"]')
if (jsonCopyBtn) jsonCopyBtn.onclick = () => void copySelected('json')

window.addEventListener('hashchange', () => {
  if (location.hash.includes('=')) restore()
})

// Warm up Geist Sans 600 used inside the collapsed metadata inspector so offline inspection needs zero fetches.
void document.fonts?.load('600 13px "Geist Sans"')

restore()

window.addEventListener('pagehide', (event) => {
  if (!event.persisted) URL.revokeObjectURL(objectURL)
})
