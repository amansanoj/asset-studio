import { formats, iconOutputs, iconSizes, iconThemes, iconVariants, parameters, reserved, validIdentifier, validOwner, controls, parseOptions } from './schema.js'
import { extractReadmeTitle } from './readme.js'

import type { AnyRenderInput as Image } from './render.js'

type Text = { owner: string; title: string; description: string; url: string }
type Fetcher = (url: string, init: RequestInit) => Promise<Response>
type Renderer = (input: Image) => Promise<Uint8Array>

type CacheStatus = 'fresh' | 'hit' | 'stale' | 'revalidated'
type AuthMode = 'authenticated' | 'unauthenticated'
type RateLimitSnapshot = {
  limit?: string
  remaining?: string
  reset?: string
}
type ErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'unavailable'
  | 'rate_limited'
  | 'auth_config'
  | 'upstream_failure'
  | 'network_error'
  | 'busy'
  | 'method_not_allowed'
  | 'uri_too_long'
  | 'internal_error'

type Entry<T = Text> = {
  value: T
  etag: string | null
  readmeEtag?: string | null
  readmeTitle?: string | null
  expires: number
  staleUntil: number
  fetchedAt: number
}

export interface RepoSummary {
  owner: string
  title: string
  fullName: string
  description: string
  url: string
  updatedAt: string
  stars: number
}

export interface DiscoverResult {
  items: RepoSummary[]
  page: number
  perPage: number
  hasMore: boolean
  mode: 'owner' | 'search'
  query: string
}

type RateBucket = 'core' | 'search'

class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: ErrorCode,
    readonly retry?: number,
    readonly resetAt?: string,
  ) {
    super(message)
  }
}

const invalid = (message = 'Invalid image parameters.') => new Problem(400, message, 'invalid_input')
const missing = (message = 'Public repository or route not found.') => new Problem(404, message, 'not_found')
const unavailable = (message = 'Repository is not publicly available.') => new Problem(404, message, 'unavailable')
const upstream = (message = 'GitHub metadata is temporarily unavailable.') => new Problem(502, message, 'upstream_failure')
const authConfig = () => new Problem(502, 'GitHub authentication is misconfigured or expired.', 'auth_config')
const network = (message = 'Could not reach GitHub. Check connectivity and retry.') => new Problem(502, message, 'network_error')

const ttl = 300 // 5 minutes fresh
const staleTtl = 3600 // 1 hour stale-while-revalidate & fallback window
const discoveryTtl = 300
const discoveryStaleTtl = 1800

function readRateLimitSnapshot(response: Response): RateLimitSnapshot | undefined {
  const limit = response.headers.get('x-ratelimit-limit') ?? undefined
  const remaining = response.headers.get('x-ratelimit-remaining') ?? undefined
  const reset = response.headers.get('x-ratelimit-reset') ?? undefined
  if (!limit && !remaining && !reset) return undefined
  return {
    ...(limit && /^\d+$/.test(limit) && { limit }),
    ...(remaining && /^\d+$/.test(remaining) && { remaining }),
    ...(reset && /^\d+$/.test(reset) && { reset }),
  }
}

function headers(
  seconds = ttl,
  cacheStatus?: CacheStatus,
  staleReason?: string,
  authMode?: AuthMode,
  quota?: RateLimitSnapshot,
) {
  return {
    'Cache-Control': seconds >= 3600
      ? `public, max-age=${seconds}`
      : `public, max-age=60, stale-while-revalidate=${seconds}`,
    'CDN-Cache-Control': `public, max-age=${seconds}, stale-while-revalidate=${seconds}`,
    'X-Content-Type-Options': 'nosniff',
    ...(cacheStatus && { 'X-OG-Cache': cacheStatus }),
    ...(staleReason && { 'X-OG-Stale-Reason': staleReason }),
    ...(authMode && { 'X-OG-Auth': authMode }),
    ...(quota?.limit && { 'X-OG-RateLimit-Limit': quota.limit }),
    ...(quota?.remaining && { 'X-OG-RateLimit-Remaining': quota.remaining }),
    ...(quota?.reset && { 'X-OG-RateLimit-Reset': quota.reset }),
  }
}

function cleanText(value: unknown, limit: number) {
  return typeof value === 'string'
    ? value.split(controls).join(' ').trim().slice(0, limit).replace(/[\ud800-\udbff]$/, '')
    : ''
}

function parseRetryAfter(response: Response): { seconds: number; resetAt?: string } {
  const retryHeader = response.headers.get('retry-after')
  if (retryHeader) {
    const numeric = Number(retryHeader)
    if (Number.isFinite(numeric) && numeric > 0) {
      const seconds = Math.min(Math.ceil(numeric), 3600)
      return { seconds, resetAt: new Date(Date.now() + seconds * 1000).toISOString() }
    }
    const dateMs = Date.parse(retryHeader)
    if (Number.isFinite(dateMs) && dateMs > Date.now()) {
      const seconds = Math.min(Math.ceil((dateMs - Date.now()) / 1000), 3600)
      return { seconds, resetAt: new Date(dateMs).toISOString() }
    }
  }
  const resetHeader = Number(response.headers.get('x-ratelimit-reset'))
  if (Number.isFinite(resetHeader) && resetHeader > 0) {
    const resetMs = resetHeader * 1000
    const diff = Math.ceil((resetMs - Date.now()) / 1000)
    if (diff > 0) {
      const seconds = Math.min(diff, 3600)
      return { seconds, resetAt: new Date(resetMs).toISOString() }
    }
  }
  return { seconds: 60 }
}

function isRateLimited(response: Response): boolean {
  if (response.status === 429) return true
  if (response.status !== 403) return false
  if (response.headers.get('x-ratelimit-remaining') === '0') return true
  if (response.headers.has('retry-after')) return true
  return false
}

function isTransientStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504
}

async function delay(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

function formatRateLimitMessage(seconds: number, bucket: RateBucket, hasToken: boolean): string {
  const wait = seconds >= 60 ? `${Math.ceil(seconds / 60)} min` : `${seconds} s`
  if (bucket === 'search') {
    return `GitHub search rate limit reached. Try again in about ${wait}, or enter owner/repo directly.`
  }
  return hasToken
    ? `GitHub rate limit reached. Try again in about ${wait}, or edit fields manually.`
    : `Public GitHub rate limit reached. Try again in about ${wait}, or edit fields manually.`
}

// Coalesce identical work, reject excess distinct jobs instead of building a queue.
function singleFlight<T>(limit: number) {
  const active = new Map<string, Promise<T>>()
  return (key: string, task: () => Promise<T>) => {
    const existing = active.get(key)
    if (existing) return existing
    if (active.size >= limit) {
      throw new Problem(503, 'Service busy. Retry shortly.', 'busy', 2)
    }
    const pending = task().finally(() => active.delete(key))
    active.set(key, pending)
    return pending
  }
}

export function createHandler(fetcher: Fetcher, render: Renderer, rawToken?: string, cache?: Cache) {
  const token = rawToken?.trim() || undefined
  const authMode: AuthMode = token ? 'authenticated' : 'unauthenticated'

  // Track rate-limit windows per auth mode and GitHub bucket so unauthenticated
  // rate limits cached in a PoP never block authenticated requests.
  const rateLimitUntil: Record<RateBucket, number> = { core: 0, search: 0 }
  const rateLimitResetAt: Record<RateBucket, string | undefined> = { core: undefined, search: undefined }
  const lastQuota: Record<RateBucket, RateLimitSnapshot | undefined> = { core: undefined, search: undefined }
  const rateLimitCacheKey = (bucket: RateBucket) => `ratelimit:${authMode}:${bucket}`

  async function checkRateLimit(bucket: RateBucket) {
    let until = rateLimitUntil[bucket]
    let resetAt = rateLimitResetAt[bucket]
    if (Date.now() >= until && cache) {
      const shared = await cacheGet<{ until: number; resetAt?: string }>(rateLimitCacheKey(bucket), (r) => r.json())
      if (shared && shared.until > Date.now()) {
        until = rateLimitUntil[bucket] = shared.until
        resetAt = rateLimitResetAt[bucket] = shared.resetAt
      }
    }
    if (Date.now() < until) {
      const remaining = Math.max(1, Math.ceil((until - Date.now()) / 1000))
      throw new Problem(
        429,
        formatRateLimitMessage(remaining, bucket, Boolean(token)),
        'rate_limited',
        remaining,
        resetAt,
      )
    }
  }

  async function recordRateLimit(bucket: RateBucket, seconds: number, resetAt?: string) {
    const until = Date.now() + seconds * 1000
    if (until > rateLimitUntil[bucket]) {
      rateLimitUntil[bucket] = until
      rateLimitResetAt[bucket] = resetAt ?? new Date(until).toISOString()
    }
    await cachePut(
      rateLimitCacheKey(bucket),
      Response.json({ until: rateLimitUntil[bucket], resetAt: rateLimitResetAt[bucket] }),
      seconds,
    )
  }

  async function cacheKeyUrl(key: string) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
    const hex = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
    return 'https://studio.amansanoj.com/.cache/' + hex
  }

  async function cacheGet<T>(key: string, read: (r: Response) => Promise<T>): Promise<T | undefined> {
    if (!cache) return undefined
    const url = await cacheKeyUrl(key)
    const hit = await cache.match(url).catch(() => undefined)
    if (!hit) return undefined
    return read(hit).catch(() => undefined)
  }

  async function cachePut(key: string, response: Response, maxAge: number) {
    if (!cache) return
    const url = await cacheKeyUrl(key)
    response.headers.set('Cache-Control', 'public, max-age=' + maxAge)
    await cache.put(url, response).catch(() => undefined)
  }

  async function githubFetch(
    url: string,
    bucket: RateBucket,
    etag?: string,
    accept = 'application/vnd.github+json',
  ): Promise<Response> {
    await checkRateLimit(bucket)
    const maxAttempts = 2
    let lastError: unknown
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const signal = AbortSignal.timeout(5000)
      try {
        const response = await fetcher(url, {
          signal,
          redirect: 'manual',
          headers: {
            Accept: accept,
            'User-Agent': 'Asset-Studio',
            ...(token && { Authorization: 'Bearer ' + token }),
            ...(etag && { 'If-None-Match': etag }),
          },
        })
        const snapshot = readRateLimitSnapshot(response)
        if (snapshot) lastQuota[bucket] = snapshot
        if (isRateLimited(response)) {
          await response.body?.cancel()
          const { seconds, resetAt } = parseRetryAfter(response)
          await recordRateLimit(bucket, seconds, resetAt)
          throw new Problem(
            429,
            formatRateLimitMessage(seconds, bucket, Boolean(token)),
            'rate_limited',
            seconds,
            resetAt,
          )
        }
        if (isTransientStatus(response.status) && attempt < maxAttempts - 1) {
          await response.body?.cancel()
          await delay(150)
          continue
        }
        return response
      } catch (error) {
        if (error instanceof Problem) throw error
        lastError = error
        if (signal.aborted) {
          if (attempt < maxAttempts - 1) {
            await delay(150)
            continue
          }
          throw new Problem(504, 'GitHub request timed out.', 'network_error')
        }
        if (attempt < maxAttempts - 1) {
          await delay(150)
          continue
        }
        throw network()
      }
    }
    throw lastError instanceof Problem ? lastError : network()
  }

  async function fetchReadmeTitle(
    name: string,
    previousEtag?: string | null,
    previousTitle?: string | null,
  ): Promise<{ title: string | null; etag: string | null }> {
    try {
      const result = await githubFetch(
        `https://api.github.com/repos/${name}/readme`,
        'core',
        previousEtag ?? undefined,
        'application/vnd.github.raw+json',
      )
      if (result.status === 304 && previousEtag) {
        return { title: previousTitle ?? null, etag: previousEtag }
      }
      if (!result.ok) {
        await result.body?.cancel()
        return { title: null, etag: null }
      }
      const etag = result.headers.get('etag')
      const raw = (await result.text()).slice(0, 131_072)
      return { title: extractReadmeTitle(raw), etag }
    } catch {
      // Missing, inaccessible, or rate-limited READMEs fall back gracefully to repo.name.
      return { title: previousTitle ?? null, etag: previousEtag ?? null }
    }
  }

  async function fetchRepo(name: string, previous?: Entry<Text>): Promise<{ entry: Entry<Text>; status: CacheStatus }> {
    const result = await githubFetch('https://api.github.com/repos/' + name, 'core', previous?.etag ?? undefined)
    const now = Date.now()
    const expires = now + ttl * 1000
    const staleUntil = now + staleTtl * 1000

    if (result.status === 304 && previous?.etag) {
      return {
        entry: { ...previous, expires, staleUntil, fetchedAt: now },
        status: 'revalidated',
      }
    }
    if (!result.ok) {
      await result.body?.cancel()
      if (result.status === 401) throw authConfig()
      if (result.status === 404 || result.status === 410) throw missing()
      if (result.status === 403) throw unavailable()
      throw upstream()
    }
    let repo: Record<string, unknown>
    try {
      repo = await result.json() as Record<string, unknown>
    } catch {
      throw upstream()
    }
    if (repo?.private !== false || repo.visibility !== 'public') throw missing()
    const ownerObj = repo.owner as { login?: unknown } | undefined
    const owner = ownerObj?.login
    const repoName = repo.name
    if (typeof owner !== 'string' || typeof repoName !== 'string' ||
      (owner + '/' + repoName).toLowerCase() !== name) throw upstream()
    const description = cleanText(repo.description, parameters.description.maxLength)
    const url = cleanText(repo.homepage, parameters.url.maxLength)
    const readme = await fetchReadmeTitle(name, previous?.readmeEtag, previous?.readmeTitle)
    const title = readme.title || repoName
    return {
      entry: {
        value: { owner, title, description, url },
        etag: result.headers.get('etag'),
        readmeEtag: readme.etag,
        readmeTitle: readme.title,
        expires,
        staleUntil,
        fetchedAt: now,
      },
      status: 'fresh',
    }
  }

  function mapSummary(repo: Record<string, unknown>): RepoSummary | null {
    if (repo?.private !== false) return null
    if (repo.visibility && repo.visibility !== 'public') return null
    const ownerObj = repo.owner as { login?: unknown } | undefined
    const owner = ownerObj?.login
    const title = repo.name
    if (typeof owner !== 'string' || typeof title !== 'string') return null
    return {
      owner,
      title,
      fullName: owner + '/' + title,
      description: cleanText(repo.description, parameters.description.maxLength),
      url: cleanText(repo.homepage, parameters.url.maxLength),
      updatedAt: typeof repo.updated_at === 'string' ? repo.updated_at : '',
      stars: typeof repo.stargazers_count === 'number' ? repo.stargazers_count : 0,
    }
  }

  async function fetchDiscovery(
    mode: 'owner' | 'search',
    query: string,
    page: number,
    perPage: number,
    previous?: Entry<DiscoverResult>,
  ): Promise<{ entry: Entry<DiscoverResult>; status: CacheStatus }> {
    const bucket: RateBucket = mode === 'owner' ? 'core' : 'search'
    const apiUrl = mode === 'owner'
      ? `https://api.github.com/users/${encodeURIComponent(query)}/repos?type=public&sort=updated&per_page=${perPage}&page=${page}`
      : `https://api.github.com/search/repositories?q=${encodeURIComponent(query + ' is:public')}&sort=updated&per_page=${perPage}&page=${page}`

    const result = await githubFetch(apiUrl, bucket, previous?.etag ?? undefined)
    const now = Date.now()
    const expires = now + discoveryTtl * 1000
    const staleUntil = now + discoveryStaleTtl * 1000

    if (result.status === 304 && previous?.etag) {
      return {
        entry: { ...previous, expires, staleUntil, fetchedAt: now },
        status: 'revalidated',
      }
    }
    if (!result.ok) {
      await result.body?.cancel()
      if (result.status === 401) throw authConfig()
      if (result.status === 404 && mode === 'owner') {
        throw missing('GitHub account or organization not found.')
      }
      if (result.status === 422) {
        throw invalid('Search query could not be processed.')
      }
      throw upstream()
    }
    let payload: unknown
    try {
      payload = await result.json()
    } catch {
      throw upstream()
    }
    const rawItems = mode === 'owner'
      ? (Array.isArray(payload) ? payload : null)
      : (payload && typeof payload === 'object' && Array.isArray((payload as { items?: unknown }).items)
        ? (payload as { items: unknown[] }).items
        : null)
    if (!rawItems) throw upstream()

    const items = rawItems
      .map((item) => item && typeof item === 'object' ? mapSummary(item as Record<string, unknown>) : null)
      .filter((item): item is RepoSummary => item !== null)
    const linkHeader = result.headers.get('link') ?? ''
    const hasMore = /rel="next"/.test(linkHeader) || (
      mode === 'search' &&
      payload !== null &&
      typeof payload === 'object' &&
      typeof (payload as { total_count?: unknown }).total_count === 'number' &&
      (payload as { total_count: number }).total_count > page * perPage
    )

    return {
      entry: {
        value: { items, page, perPage, hasMore, mode, query },
        etag: result.headers.get('etag'),
        expires,
        staleUntil,
        fetchedAt: now,
      },
      status: 'fresh',
    }
  }

  const repos = new Map<string, Entry<Text>>()
  const discoveries = new Map<string, Entry<DiscoverResult>>()
  const images = new Map<string, Uint8Array>()
  const getRepo = singleFlight<{ entry: Entry<Text>; status: CacheStatus; staleReason?: string }>(8)
  const getDiscover = singleFlight<{ entry: Entry<DiscoverResult>; status: CacheStatus; staleReason?: string }>(6)
  const getImage = singleFlight<Uint8Array>(2)
  let bytes = 0

  function setLru<T>(map: Map<string, T>, key: string, value: T, limit: number) {
    map.delete(key)
    if (map.size >= limit) map.delete(map.keys().next().value!)
    map.set(key, value)
  }

  function isFallbackEligible(error: unknown): error is Problem {
    return error instanceof Problem && (
      error.code === 'rate_limited' ||
      error.code === 'upstream_failure' ||
      error.code === 'network_error' ||
      error.code === 'busy'
    )
  }

  async function metadata(owner: string, title: string): Promise<{ value: Text; status: CacheStatus; staleReason?: string }> {
    if (!validIdentifier(owner, title)) throw invalid()
    const key = (owner + '/' + title).toLowerCase()
    const now = Date.now()
    const mem = repos.get(key)
    if (mem && mem.expires > now) {
      return { value: mem.value, status: 'hit' }
    }
    const result = await getRepo(key, async () => {
      const cached = mem ?? await cacheGet<Entry<Text>>('github:' + key, (r) => r.json())
      if (cached && cached.expires > Date.now()) {
        setLru(repos, key, cached, 256)
        return { entry: cached, status: 'hit' as CacheStatus }
      }
      const usableStale = cached && (cached.staleUntil ?? cached.expires) > Date.now() ? cached : undefined
      try {
        const fetched = await fetchRepo(key, usableStale)
        setLru(repos, key, fetched.entry, 256)
        await cachePut('github:' + key, Response.json(fetched.entry), staleTtl)
        return fetched
      } catch (error) {
        if (usableStale && isFallbackEligible(error)) {
          setLru(repos, key, usableStale, 256)
          return { entry: usableStale, status: 'stale' as CacheStatus, staleReason: error.code }
        }
        throw error
      }
    })
    return { value: result.entry.value, status: result.status, staleReason: result.staleReason }
  }

  async function discover(searchParams: URLSearchParams): Promise<{ value: DiscoverResult; status: CacheStatus; staleReason?: string }> {
    const rawOwner = searchParams.get('owner')?.trim() ?? ''
    const rawQuery = searchParams.get('q')?.trim() ?? ''
    const rawPage = searchParams.get('page') ?? '1'
    const rawPerPage = searchParams.get('per_page') ?? '20'

    if (!/^\d+$/.test(rawPage) || !/^\d+$/.test(rawPerPage)) throw invalid('Invalid pagination parameters.')
    const page = Number(rawPage)
    const perPage = Number(rawPerPage)
    if (page < 1 || page > 10 || perPage < 1 || perPage > 30) throw invalid('Pagination out of range.')

    let mode: 'owner' | 'search'
    let query: string
    if (rawOwner) {
      if (controls.test(rawOwner) || !validOwner(rawOwner)) throw invalid('Invalid GitHub owner or organization.')
      mode = 'owner'
      query = rawOwner.toLowerCase()
    } else if (rawQuery) {
      if (controls.test(rawQuery) || rawQuery.length < 2 || rawQuery.length > 100) {
        throw invalid('Enter at least 2 characters to search repositories.')
      }
      mode = 'search'
      query = rawQuery
    } else {
      throw invalid('Provide an owner or search query.')
    }

    const cacheKey = `discover:${mode}:${query.toLowerCase()}:${page}:${perPage}`
    const now = Date.now()
    const mem = discoveries.get(cacheKey)
    if (mem && mem.expires > now) {
      return { value: mem.value, status: 'hit' }
    }
    const result = await getDiscover(cacheKey, async () => {
      const cached = mem ?? await cacheGet<Entry<DiscoverResult>>(cacheKey, (r) => r.json())
      if (cached && cached.expires > Date.now()) {
        setLru(discoveries, cacheKey, cached, 128)
        return { entry: cached, status: 'hit' as CacheStatus }
      }
      const usableStale = cached && (cached.staleUntil ?? cached.expires) > Date.now() ? cached : undefined
      try {
        const fetched = await fetchDiscovery(mode, query, page, perPage, usableStale)
        setLru(discoveries, cacheKey, fetched.entry, 128)
        await cachePut(cacheKey, Response.json(fetched.entry), discoveryStaleTtl)
        return fetched
      } catch (error) {
        if (usableStale && isFallbackEligible(error)) {
          setLru(discoveries, cacheKey, usableStale, 128)
          return { entry: usableStale, status: 'stale' as CacheStatus, staleReason: error.code }
        }
        throw error
      }
    })
    return { value: result.entry.value, status: result.status, staleReason: result.staleReason }
  }

  function image(input: Image) {
    const key = JSON.stringify(input)
    const contentType = input.format === 'icon' && input.output === 'svg'
      ? 'image/svg+xml; charset=utf-8'
      : 'image/png'
    const cached = images.get(key)
    if (cached) {
      images.delete(key)
      images.set(key, cached)
      return cached
    }
    return getImage(key, async () => {
      const hit = await cacheGet<Uint8Array>('asset:' + key, async (r) => new Uint8Array(await r.arrayBuffer()))
      const data = hit ?? await render(input)
      if (!hit) {
        await cachePut('asset:' + key, new Response(new Uint8Array(data), { headers: { 'Content-Type': contentType } }), ttl)
      }
      images.set(key, data)
      bytes += data.byteLength
      while (images.size > 64 || bytes > 4 * 1024 ** 2) {
        const [oldest, oldestData] = images.entries().next().value!
        images.delete(oldest)
        bytes -= oldestData.byteLength
      }
      return data
    })
  }

  function buildRenderInput(options: ReturnType<typeof parseOptions>, defaults?: { title: string; description: string; url: string }): Image {
    if (options.format === 'icon') {
      const title = options.title ?? defaults?.title ?? ''
      if (!title) throw invalid('A title is required.')
      if (title.length > 64) throw invalid('Invalid title.')
      return {
        format: 'icon',
        title,
        theme: options.theme,
        variant: options.variant,
        output: options.output,
        size: options.size,
      }
    }
    const title = options.title ?? defaults?.title ?? ''
    if (!title) throw invalid('A title is required.')
    return {
      title,
      description: options.description ?? defaults?.description ?? '',
      url: options.url ?? defaults?.url ?? '',
      format: options.format,
      scale: options.scale,
    }
  }

  function assetContentType(input: Image) {
    return input.format === 'icon' && input.output === 'svg'
      ? 'image/svg+xml; charset=utf-8'
      : 'image/png'
  }

  async function respond(request: Request) {
    if (!['GET', 'HEAD'].includes(request.method)) {
      throw new Problem(405, 'Use GET or HEAD.', 'method_not_allowed')
    }
    if (request.url.length > 4096) {
      throw new Problem(414, 'URL too long.', 'uri_too_long')
    }
    const { pathname, searchParams } = new URL(request.url)
    if (/%(?![a-f\d]{2})/i.test(request.url)) throw invalid()
    let path: string[]
    try {
      path = pathname.replace(/\/$/, '').slice(1).split('/').map(decodeURIComponent)
    } catch { throw invalid() }
    const [first, second] = path
    if (first === 'api' && second === 'config' && path.length === 2) {
      return Response.json({
        formats,
        parameters,
        iconOptions: { themes: iconThemes, variants: iconVariants, outputs: iconOutputs, sizes: iconSizes },
      }, { headers: headers(3600) })
    }
    if (first === 'api' && second === 'repos' && path.length === 2) {
      const result = await discover(searchParams)
      const bucket: RateBucket = result.value.mode === 'owner' ? 'core' : 'search'
      return Response.json(result.value, {
        headers: headers(discoveryTtl, result.status, result.staleReason, authMode, lastQuota[bucket]),
      })
    }
    if (first === 'api' && second === 'meta' && path.length === 4) {
      const result = await metadata(path[2]!, path[3]!)
      return Response.json(result.value, {
        headers: headers(ttl, result.status, result.staleReason, authMode, lastQuota.core),
      })
    }
    if (first === 'manual' && path.length === 1) {
      let options
      try { options = parseOptions(searchParams) }
      catch (error) { throw invalid((error as Error).message) }
      const input = buildRenderInput(options)
      const data = await image(input)
      return new Response(new Uint8Array(data), {
        headers: {
          ...headers(ttl),
          'Content-Type': assetContentType(input),
          'Content-Length': String(data.byteLength),
        },
      })
    }
    if (path.length !== 2 || !first || !second || reserved.includes(first.toLowerCase())) {
      throw missing()
    }
    let options
    try { options = parseOptions(searchParams) }
    catch (error) { throw invalid((error as Error).message) }
    const fetched = await metadata(first, second)
    const input = buildRenderInput(options, fetched.value)
    const data = await image(input)
    return new Response(new Uint8Array(data), {
      headers: {
        ...headers(ttl, fetched.status, fetched.staleReason),
        'Content-Type': assetContentType(input),
        'Content-Length': String(data.byteLength),
      },
    })
  }

  return async function handle(request: Request): Promise<Response> {
    let response: Response
    try {
      response = await respond(request)
    } catch (error) {
      const failure = error instanceof Problem
        ? error
        : new Problem(500, 'Image generation failed.', 'internal_error')
      response = Response.json(
        {
          error: failure.message,
          code: failure.code,
          ...(failure.code === 'rate_limited' && { auth: authMode }),
          ...(failure.retry && { retryAfter: failure.retry }),
          ...(failure.resetAt && { resetAt: failure.resetAt }),
        },
        {
          status: failure.status,
          headers: {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            ...(failure.code === 'rate_limited' && { 'X-OG-Auth': authMode }),
            ...(failure.status === 405 && { Allow: 'GET, HEAD' }),
            ...(failure.retry && { 'Retry-After': String(failure.retry) }),
          },
        },
      )
    }
    return request.method === 'HEAD' ? new Response(null, response) : response
  }
}
