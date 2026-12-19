import { formats, parameters, reserved, validIdentifier, controls, parseOptions } from './schema.js'

import type { RenderInput as Image } from './render.js'

type Text = Omit<Image, 'format' | 'scale'>
type Fetcher = (url: string, init: RequestInit) => Promise<Response>
type Renderer = (input: Image) => Promise<Uint8Array>
type Entry = { value: Text; etag: string | null; expires: number }

class Problem extends Error {
  constructor(readonly status: number, message: string, readonly retry?: number) {
    super(message)
  }
}

const invalid = () => new Problem(400, 'Invalid image parameters.')
const missing = () => new Problem(404, 'Public repository or route not found.')
const upstream = () => new Problem(502, 'GitHub metadata unavailable.')
const ttl = 300

function headers(seconds = ttl) {
  return {
    'Cache-Control': 'public, max-age=60',
    'CDN-Cache-Control': 'public, max-age=' + seconds,
    'X-Content-Type-Options': 'nosniff',
  }
}

// Reject redirects, including those to renamed repositories. Never forward a token.
async function lookup(fetcher: Fetcher, name: string, previous?: Entry, token?:string): Promise<Entry> {
  const signal = AbortSignal.timeout(5000)
  try {

    const result = await fetcher('https://api.github.com/repos/' + name, {
      signal,
      redirect: 'manual',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Repo-OG-Generator',
        ...(token && { Authorization: 'Bearer ' + token }),
        ...(previous?.etag && { 'If-None-Match': previous.etag }),
      },
    })
    const expires = Date.now() + ttl * 1000
    if (result.status === 304 && previous?.etag) return { ...previous, expires }
    if (!result.ok) {
      await result.body?.cancel()
      if (result.status === 404 || result.status === 410) throw missing()
      if (result.status === 429 || (result.status === 403 &&
          (result.headers.get('x-ratelimit-remaining') === '0' || result.headers.has('retry-after')))) {
        const after = Number(result.headers.get('retry-after')) ||
          Math.ceil(Number(result.headers.get('x-ratelimit-reset')) - Date.now() / 1000)
        throw new Problem(429, 'GitHub rate limit reached.', after > 0 ? Math.min(after, 3600) : 60)
      }
      throw upstream()
    }
    const repo = await result.json()
    if (repo?.private !== false || repo.visibility !== 'public') throw missing()
    const owner = repo.owner?.login
    const title = repo.name
    if (typeof owner !== 'string' || typeof title !== 'string' ||
        (owner + '/' + title).toLowerCase() !== name) throw upstream()
    const clean = (value: unknown, limit: number) => typeof value === 'string'
      ? value.split(controls).join(' ').trim().slice(0, limit).replace(/[\ud800-\udbff]$/, '') : ''
    const description = clean(repo.description, parameters.description.maxLength)
    const url = clean(repo.homepage, parameters.url.maxLength)
    return { value: { owner, title, description, url }, etag: result.headers.get('etag'), expires }
  } catch (error) {
    if (error instanceof Problem) throw error
    if (signal.aborted) throw new Problem(504, 'GitHub request timed out.')
    throw upstream()
  }
}

// Coalesce identical work, reject excess distinct jobs instead of building a queue.
function singleFlight<T>(limit: number) {
  const active = new Map<string, Promise<T>>()
  return (key: string, task: () => Promise<T>) => {
    const existing = active.get(key)
    if (existing) return existing
    if (active.size >= limit) throw new Problem(503, 'Service busy. Retry shortly.', 2)
    const pending = task().finally(() => active.delete(key))
    active.set(key, pending)
    return pending
  }
}

export function createHandler(fetcher: Fetcher, render: Renderer, token?:string, cache?:Cache) {
  // The cache is per data center. Only validated public metadata and final PNGs enter it.
  async function shared<T>(key:string, read:(r:Response)=>Promise<T>, compute:()=>Promise<T>, encode:(value:T)=>Response) {
    if (!cache) return compute()
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
    const url = 'https://og.amansanoj.com/.cache/' + Array.from(new Uint8Array(digest), n=>n.toString(16).padStart(2,'0')).join('')
    const hit = await cache.match(url).catch(()=>undefined)
    if (hit) return read(hit)
    const value = await compute()
    const response = encode(value)
    response.headers.set('Cache-Control','public, max-age=' + ttl)
    await cache.put(url,response).catch(()=>undefined)
    return value
  }
  const repos = new Map<string, Entry>()
  const images = new Map<string, Uint8Array>()
  const getRepo = singleFlight<Entry>(8)
  const getImage = singleFlight<Uint8Array>(2)
  let bytes = 0

  async function metadata(owner: string, title: string) {
    if (!validIdentifier(owner, title)) throw invalid()
    const key = (owner + '/' + title).toLowerCase()
    const entry = repos.get(key)
    if (entry && entry.expires > Date.now()) return entry.value
    const result = await getRepo(key, async () => {
      const fresh = await shared<Entry>('github:'+key, r=>r.json(), () => lookup(fetcher, key, entry, token), value=>Response.json(value))
      repos.delete(key)
      if (repos.size >= 256) repos.delete(repos.keys().next().value!)
      repos.set(key, fresh)
      return fresh
    })
    return result.value
  }

  function image(input: Image) {
    const key = JSON.stringify(input)
    const cached = images.get(key)
    if (cached) {
      images.delete(key)
      images.set(key, cached)
      return cached
    }
    return getImage(key, async () => {
      const png = await shared<Uint8Array>('png:'+key, async r=>new Uint8Array(await r.arrayBuffer()),
        () => render(input), data=>new Response(new Uint8Array(data)))
      images.set(key, png)
      bytes += png.byteLength
      while (images.size > 64 || bytes > 4 * 1024 ** 2) {
        const [oldest, data] = images.entries().next().value!
        images.delete(oldest)
        bytes -= data.byteLength
      }
      return png
    })
  }

  async function respond(request: Request) {
    if (!['GET', 'HEAD'].includes(request.method)) throw new Problem(405, 'Use GET or HEAD.')
    if (request.url.length > 4096) throw new Problem(414, 'URL too long.')
    const { pathname, searchParams } = new URL(request.url)
    if (/%(?![a-f\d]{2})/i.test(request.url)) throw invalid()
    let path: string[]
    try {
      path = pathname.replace(/\/$/, '').slice(1).split('/').map(decodeURIComponent)
    } catch { throw invalid() }
    const [first, second] = path
    if (first === 'api' && second === 'config' && path.length === 2) {
      return Response.json({ formats, parameters }, { headers: headers(3600) })
    }
    if (first === 'api' && second === 'meta' && path.length === 4) {
      return Response.json(await metadata(path[2]!, path[3]!), { headers: headers() })
    }
    const alias = (first === 'api' || !first) && (path.length === 1 ||
      (path.length === 2 && second === 'index')) && searchParams.has('reponame')
    if (!alias && (!first || reserved.includes(first.toLowerCase()) || path.length > 2 ||
        (path.length === 1 && /^(favicon\..*|robots\.txt|sitemap.*\.xml|.*\.(js|css|woff2?|svg|png|webmanifest))$/i.test(first)))) {
      throw missing()
    }
    let options
    try { options = parseOptions(searchParams) }
    catch (error) { throw new Problem(400, (error as Error).message) }
    let content: Text = { owner: '', title: '', description: '', url: '' }
    if (!alias && path.length === 2) content = await metadata(first!, second!)
    else if (!alias && first !== 'manual') {
      if (!first || first.length > parameters.title.maxLength || controls.test(first) ||
          /[\\/]/.test(first)) throw invalid()
      content.title = first.trim()
    }
    const input = { ...content, ...options }
    if (!input.title) throw new Problem(400, 'A title is required.')
    const png = await image(input)
    return new Response(new Uint8Array(png), {
      headers: { ...headers(), 'Content-Type': 'image/png', 'Content-Length': String(png.byteLength) },
    })
  }

  return async function handle(request: Request): Promise<Response> {
    let response: Response
    try {
      response = await respond(request)
    } catch (error) {
      const failure = error instanceof Problem ? error : new Problem(500, 'Image generation failed.')
      response = Response.json({ error: failure.message }, {
        status: failure.status,
        headers: {
          'Cache-Control': 'no-store',
          ...(failure.status === 405 && { Allow: 'GET, HEAD' }),
          ...(failure.retry && { 'Retry-After': String(failure.retry) }),
        },
      })
    }
    return request.method === 'HEAD' ? new Response(null, response) : response
  }
}
