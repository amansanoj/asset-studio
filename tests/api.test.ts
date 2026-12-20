import { expect, test } from 'bun:test'
import { render } from '../scripts/local.js'
import { createHandler } from '../src/api.js'
import { parseRepository } from '../src/schema.js'

const request = (path: string, method = 'GET') => new Request('https://example.org' + path, { method })
const repo = { name: 'Repo', owner: { login: 'Author' }, private: false, visibility: 'public',
  description: 'A description', homepage: 'https://example.org', internal: 'omit' }
const echo = async (input: unknown) => Buffer.from(JSON.stringify(input))
const offline = async () => { throw Error('No network expected') }

test('repository identifiers and URLs disallow redirects and unexpected hosts', () => {
  expect(parseRepository('https://github.com/Author/Repo/')).toBe('Author/Repo')
  expect(parseRepository('Author/Repo')).toBe('Author/Repo')
  for (const text of ['https://github.com@evil.com/a/b','https://evil.com/a/b','a/..','a--b/c','a/b?x','a/b/c','a/%2F']) {
    expect(parseRepository(text)).toBeNull()
  }
})

test('GitHub requests are scoped and deduplicated, overrides are explicit', async () => {
  let calls = 0
  let renders = 0
  const get = createHandler(async (url, init) => {
    if (url.endsWith('/readme')) {
      return new Response('# Repo\n', { status: 200, headers: { etag: '"r1"' } })
    }
    calls++
    expect(url).toBe('https://api.github.com/repos/author/repo')
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(init.redirect).toBe('manual')
    return Response.json(repo)
  }, async input => { renders++; return echo(input) })
  const paths = ['/api/meta/Author/Repo', '/author/repo', '/Author/Repo?scale=1.0']
  const [metadata, image, same] = await Promise.all(paths.map(async p => (await get(request(p))).json()))
  expect(metadata).toEqual({owner:'Author',title:'Repo',description:repo.description,url:repo.homepage})
  expect(image).toEqual({title:'Repo',description:repo.description,url:repo.homepage,format:'og',scale:1})
  expect(image).toEqual(same)
  expect(calls).toBe(1)
  expect(renders).toBe(1)
  const other = await get(request('/author/repo?description=&url=&title=A%2BB&format=banner&scale=2'))
  expect(await other.json()).toEqual({title:'A+B',description:'',url:'',format:'banner',scale:2})
  expect(calls).toBe(1)
  expect(renders).toBe(2)
})

test('manual requests bypass GitHub and retired aliases are rejected', async () => {
  let calls = 0
  const get = createHandler(offline, async input => { calls++; return echo(input) })
  const ok = await get(request('/manual?title=repo'))
  expect(ok.status).toBe(200)
  expect((await ok.json()).title).toBe('repo')
  expect(calls).toBe(1)
  expect((await get(request('/repo?variant=accent'))).status).toBe(404)
  expect((await get(request('/api/index?reponame=repo'))).status).toBe(404)
  expect((await get(request('/api?reponame=repo'))).status).toBe(404)
  expect((await get(request('/manual?title=repo&owner=amansanoj'))).status).toBe(400)
  expect((await get(request('/manual?title=repo&lockup=demo'))).status).toBe(400)
  expect((await get(request('/manual?title=repo&variant=accent'))).status).toBe(400)
})

test('malformed inputs and static routes fail before any upstream request', async () => {
  const get = createHandler(offline, echo)
  for (const path of ['/manual','/a/b?scale=3.01','/a/b?scale=1junk','/manual?title=%00',
    '/manual?scale=1e0&title=a','/manual?title=a&title=b','/manual?format=constructor&title=a','/manual?bad=x&title=a',
    '/manual?title=a&description='+'x'.repeat(351),'/manual?title=%zz','/a/%2F','/-owner/test']) {
    expect((await get(request(path))).status).toBe(400)
  }
  for (const path of ['/assets/file','/favicon.svg','/robots.txt','/sitemap.xml','/api/x','/a/b/c','/single']) {
    expect((await get(request(path))).status).toBe(404)
  }
  expect((await get(request('/manual','POST'))).status).toBe(405)
  expect((await get(request('/'+'x'.repeat(4100)))).status).toBe(414)
})

test('private, internal, malformed, redirected and rate limited responses fail closed', async () => {
  const cases: [Response,number][] = [
    [Response.json({...repo,private:true}),404], [Response.json({...repo,visibility:'internal'}),404],
    [Response.json({...repo,name:'mismatch'}),502], [new Response(null,{status:404}),404],
    [new Response(null,{status:403,headers:{'x-ratelimit-remaining':'0'}}),429],
    [new Response(null,{status:429}),429], [new Response('secret',{status:500}),502],
    [Response.redirect('https://example.org'),502], [new Response('bad'),502],
  ]
  for (const [upstream,status] of cases) {
    const result = await createHandler(async () => upstream, echo)(request('/author/repo'))
    expect(result.status).toBe(status)
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(result.headers.get('content-type')).toContain('application/json')
    expect(await result.text()).not.toMatch(/secret|description|internal|homepage/i)
    if (status===429) expect(result.headers.has('retry-after')).toBe(true)
  }
})

test('busy renderer rejects extra unique jobs, deduplicates and recovers', async () => {
  const latch = Promise.withResolvers<Buffer>()
  const get = createHandler(offline, () => latch.promise)
  const jobs = ['/manual?title=a','/manual?title=a','/manual?title=b'].map(path => get(request(path)))
  expect((await get(request('/manual?title=c'))).status).toBe(503)
  latch.resolve(Buffer.from('test'))
  for (const response of await Promise.all(jobs)) expect(response.status).toBe(200)
  expect((await get(request('/manual?title=c'))).status).toBe(200)
})

test('production handler emits real PNG, cache and HEAD headers', async () => {
  const handle = createHandler(offline, (input) => {
    if (input.format === 'icon') throw Error('Unexpected icon render')
    return render(input)
  })
  const config = await handle(request('/api/config'))
  expect((await config.json()).formats.github.width).toBe(1280)
  const path = '/manual?title=demo&format=github'
  const result = await handle(request(path))
  expect(result.headers.get('content-type')).toBe('image/png')
  expect(result.headers.get('cdn-cache-control')).toContain('max-age=300')
  const png = Buffer.from(await result.arrayBuffer())
  expect(png.toString('ascii',1,4)).toBe('PNG')
  expect(png.readUInt32BE(16)).toBe(1280)
  const head = await handle(request(path,'HEAD'))
  expect(await head.text()).toBe('')
  expect(head.headers.get('content-length')).toBe(String(png.length))
})

test('the shared cache survives handler replacement and separates rendering inputs', async () => {
  const store = new Map<string,Response>()
  const cache = {
    async match(key:string) { return store.get(key)?.clone() },
    async put(key:string,response:Response) { store.set(key,response.clone()) }
  } as unknown as Cache
  let renders = 0
  let upstream = 0
  const fresh = () => createHandler(async (url) => {
    if (url.endsWith('/readme')) return new Response(null, { status: 404 })
    upstream++
    return Response.json(repo)
  }, async input => {
    renders++
    return echo(input)
  }, undefined, cache)
  const result = async (path:string) => (await fresh()(request(path))).json()
  const original = await result('/Author/Repo')
  expect(await result('/author/repo?scale=1.00&format=og')).toEqual(original)
  expect(renders).toBe(1)
  for(const query of ['title=changed','url=','description=','format=banner','scale=2']){
    expect(await result('/author/repo?'+query)).not.toEqual(original)
  }
  expect(upstream).toBe(1)
  expect(renders).toBe(6)
  expect(store.size).toBe(7)
  for(const [url,response] of store){
    expect(url).toMatch(/^https:\/\/studio\.amansanoj\.com\/\.cache\/[a-f0-9]{64}$/)
    const cc = response.headers.get('cache-control') ?? ''
    expect(cc.includes('max-age=300') || cc.includes('max-age=3600')).toBe(true)
  }
})

test('authenticated requests send Bearer token, never leak it, and handle 401 cleanly', async () => {
  const secret = 'github_pat_mock_secret_value_12345'
  const seenAuth: (string | null)[] = []
  const okHandler = createHandler(async (url, init) => {
    if (url.endsWith('/readme')) {
      return new Response('# ![Public Tool](https://studio.amansanoj.com/other-org/public-tool?format=banner)\n', { status: 200 })
    }
    expect(url).toBe('https://api.github.com/repos/other-org/public-tool')
    seenAuth.push(new Headers(init.headers).get('authorization'))
    return Response.json({
      name: 'public-tool',
      owner: { login: 'other-org' },
      private: false,
      visibility: 'public',
      description: 'Public repo outside account',
      homepage: '',
    })
  }, echo, secret)
  const ok = await okHandler(request('/api/meta/other-org/public-tool'))
  expect(ok.status).toBe(200)
  expect(seenAuth).toEqual(['Bearer ' + secret])
  const okText = await ok.text()
  expect(okText).not.toContain(secret)
  expect(JSON.parse(okText).title).toBe('Public Tool')

  const badAuth = createHandler(async () => new Response('Bad credentials ' + secret, { status: 401 }), echo, secret)
  const fail = await badAuth(request('/api/meta/other-org/public-tool'))
  expect(fail.status).toBe(502)
  const failBody = await fail.json()
  expect(failBody.code).toBe('auth_config')
  expect(JSON.stringify(failBody)).not.toContain(secret)
})

test('ETag conditional revalidation, stale fallback, and rate-limit circuit breaker work', async () => {
  const store = new Map<string, Response>()
  const cache = {
    async match(key: string) { return store.get(key)?.clone() },
    async put(key: string, response: Response) { store.set(key, response.clone()) },
  } as unknown as Cache

  let calls = 0
  let mode: 'ok' | '304' | '429' | '503-then-ok' = 'ok'
  const handler = createHandler(async (url, init) => {
    if (url.endsWith('/readme')) return new Response('# Repo\n', { status: 200, headers: { etag: '"r1"' } })
    calls++
    const headers = new Headers(init.headers)
    if (mode === 'ok') {
      return Response.json(repo, { headers: { etag: '"v1"' } })
    }
    if (mode === '304') {
      expect(headers.get('if-none-match')).toBe('"v1"')
      return new Response(null, { status: 304 })
    }
    if (mode === '429') {
      return new Response(null, { status: 429, headers: { 'retry-after': '120' } })
    }
    if (calls === 1) return new Response(null, { status: 503 })
    return Response.json(repo, { headers: { etag: '"v2"' } })
  }, echo, undefined, cache)

  // First fetch populates cache with ETag.
  const first = await handler(request('/api/meta/author/repo'))
  expect(first.status).toBe(200)
  expect(first.headers.get('x-og-cache')).toBe('fresh')

  // Expire entry in cache to simulate stale window.
  for (const [key, res] of store) {
    const entry = await res.json()
    entry.expires = Date.now() - 1000
    entry.staleUntil = Date.now() + 60_000
    store.set(key, Response.json(entry, { headers: res.headers }))
  }

  // Revalidate via fresh handler (new in-memory map, same shared cache).
  mode = '304'
  const revalidator = createHandler(async (_url, init) => {
    calls++
    expect(new Headers(init.headers).get('if-none-match')).toBe('"v1"')
    return new Response(null, { status: 304 })
  }, echo, undefined, cache)
  const reval = await revalidator(request('/api/meta/author/repo'))
  expect(reval.status).toBe(200)
  expect(reval.headers.get('x-og-cache')).toBe('revalidated')

  // Force stale again and simulate rate limit -> falls back to stale metadata and trips breaker.
  for (const [key, res] of store) {
    const entry = await res.json()
    entry.expires = Date.now() - 1000
    entry.staleUntil = Date.now() + 60_000
    store.set(key, Response.json(entry, { headers: res.headers }))
  }
  let limitedCalls = 0
  const limited = createHandler(async () => {
    limitedCalls++
    return new Response(null, { status: 429, headers: { 'retry-after': '120' } })
  }, echo, undefined, cache)
  const staleRes = await limited(request('/api/meta/author/repo'))
  expect(staleRes.status).toBe(200)
  expect(staleRes.headers.get('x-og-cache')).toBe('stale')
  expect(staleRes.headers.get('x-og-stale-reason')).toBe('rate_limited')
  expect(limitedCalls).toBe(1)

  // Uncached repo while rate-limited skips outbound request completely.
  const blocked = await limited(request('/api/meta/other/repo'))
  expect(blocked.status).toBe(429)
  const blockedJson = await blocked.json()
  expect(blockedJson.code).toBe('rate_limited')
  expect(blockedJson.auth).toBe('unauthenticated')
  expect(blocked.headers.get('x-og-auth')).toBe('unauthenticated')
  expect(limitedCalls).toBe(1)

  // Authenticated handler sharing the same cache is NOT blocked by the
  // unauthenticated rate-limit circuit breaker and reports safe quota headers.
  let authCalls = 0
  const authenticated = createHandler(async (url, init) => {
    if (url.endsWith('/readme')) return new Response(null, { status: 404 })
    authCalls++
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer mock_pat')
    return Response.json({
      name: 'repo',
      owner: { login: 'other' },
      private: false,
      visibility: 'public',
      description: 'Public',
      homepage: '',
    }, {
      headers: {
        'x-ratelimit-limit': '5000',
        'x-ratelimit-remaining': '4999',
        'x-ratelimit-reset': '1800000000',
      },
    })
  }, echo, 'mock_pat', cache)
  const authRes = await authenticated(request('/api/meta/other/repo'))
  expect(authRes.status).toBe(200)
  expect(authCalls).toBe(1)
  expect(authRes.headers.get('x-og-auth')).toBe('authenticated')
  expect(authRes.headers.get('x-og-ratelimit-limit')).toBe('5000')
  expect(authRes.headers.get('x-og-ratelimit-remaining')).toBe('4999')

  // Transient 503 retries once and recovers.
  let retryCalls = 0
  const retrying = createHandler(async (url) => {
    if (url.endsWith('/readme')) return new Response(null, { status: 404 })
    retryCalls++
    if (retryCalls === 1) return new Response(null, { status: 503 })
    return Response.json(repo)
  }, echo)
  const recovered = await retrying(request('/api/meta/author/repo'))
  expect(recovered.status).toBe(200)
  expect(retryCalls).toBe(2)
})

test('repository discovery supports owner listing, search, pagination, caching and validation', async () => {
  let calls = 0
  const handler = createHandler(async (url) => {
    calls++
    if (url.startsWith('https://api.github.com/users/amansanoj/repos')) {
      return Response.json([
        {
          name: 'asset-studio',
          owner: { login: 'amansanoj' },
          private: false,
          visibility: 'public',
          description: 'Social images',
          homepage: 'https://studio.amansanoj.com',
          updated_at: '2026-12-01T00:00:00Z',
          stargazers_count: 10,
        },
        {
          name: 'secret-repo',
          owner: { login: 'amansanoj' },
          private: true,
          visibility: 'private',
          description: 'Should be filtered out',
        },
      ], { headers: { link: '<https://api.github.com/users/amansanoj/repos?page=2>; rel="next"' } })
    }
    if (url.startsWith('https://api.github.com/search/repositories')) {
      return Response.json({
        total_count: 2,
        items: [
          {
            name: 'brand',
            owner: { login: 'amansanoj' },
            private: false,
            visibility: 'public',
            description: 'Design system',
            homepage: 'https://brand.amansanoj.com',
          },
        ],
      })
    }
    return new Response(null, { status: 404 })
  }, echo)

  const ownerRes = await handler(request('/api/repos?owner=amansanoj&page=1&per_page=20'))
  expect(ownerRes.status).toBe(200)
  const ownerJson = await ownerRes.json()
  expect(ownerJson.hasMore).toBe(true)
  expect(ownerJson.items.length).toBe(1)
  expect(ownerJson.items[0].fullName).toBe('amansanoj/asset-studio')

  // Repeated owner query hits cache.
  const ownerHit = await handler(request('/api/repos?owner=amansanoj&page=1&per_page=20'))
  expect(ownerHit.headers.get('x-og-cache')).toBe('hit')
  expect(calls).toBe(1)

  const searchRes = await handler(request('/api/repos?q=brand'))
  expect(searchRes.status).toBe(200)
  const searchJson = await searchRes.json()
  expect(searchJson.mode).toBe('search')
  expect(searchJson.items[0].fullName).toBe('amansanoj/brand')
  expect(calls).toBe(2)

  expect((await handler(request('/api/repos'))).status).toBe(400)
  expect((await handler(request('/api/repos?q=a'))).status).toBe(400)
  expect((await handler(request('/api/repos?owner=a--b'))).status).toBe(400)
  expect((await handler(request('/api/repos?owner=amansanoj&page=99'))).status).toBe(400)
})

test('self-referential README banner H1 resolves alt text without recursive fetches', async () => {
  const seenUrls: string[] = []
  const handler = createHandler(async (url) => {
    seenUrls.push(url)
    if (url.endsWith('/readme')) {
      return new Response('# ![Asset Studio](https://studio.amansanoj.com/amansanoj/asset-studio?format=banner)\n', { status: 200 })
    }
    if (url === 'https://api.github.com/repos/amansanoj/asset-studio') {
      return Response.json({
        name: 'asset-studio',
        owner: { login: 'amansanoj' },
        private: false,
        visibility: 'public',
        description: 'Generate publication images and application icons using the Aman Sanoj design system.',
        homepage: 'https://studio.amansanoj.com',
      })
    }
    throw new Error('Unexpected fetch: ' + url)
  }, echo)
  const meta = await handler(request('/api/meta/amansanoj/asset-studio'))
  expect(meta.status).toBe(200)
  expect((await meta.json()).title).toBe('Asset Studio')
  expect(seenUrls).toEqual([
    'https://api.github.com/repos/amansanoj/asset-studio',
    'https://api.github.com/repos/amansanoj/asset-studio/readme',
  ])
})
