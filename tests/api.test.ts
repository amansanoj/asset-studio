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
    calls++
    expect(url).toBe('https://api.github.com/repos/author/repo')
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(init.redirect).toBe('manual')
    return Response.json(repo)
  }, async input => { renders++; return echo(input) })
  const paths = ['/api/meta/Author/Repo', '/author/repo', '/Author/Repo?scale=1.0']
  const [metadata, image, same] = await Promise.all(paths.map(async p => (await get(request(p))).json()))
  expect(metadata).toEqual({owner:'Author',title:'Repo',description:repo.description,url:repo.homepage})
  expect(image).toEqual({...metadata,format:'og',scale:1})
  expect(image).toEqual(same)
  expect(calls).toBe(1)
  expect(renders).toBe(1)
  const other = await get(request('/author/repo?description=&url=&owner=&title=A%2BB&format=banner&scale=2'))
  expect(await other.json()).toEqual({owner:'',title:'A+B',description:'',url:'',format:'banner',scale:2})
  expect(calls).toBe(1)
  expect(renders).toBe(2)
})

test('manual and legacy requests bypass GitHub and use one image cache', async () => {
  let calls = 0
  const get = createHandler(offline, async input => { calls++; return echo(input) })
  for (const route of ['/manual?title=repo','/repo?variant=accent','/other?reponame=repo','/api/index?reponame=repo','/api?reponame=repo']) {
    const result = await get(request(route))
    expect(result.status).toBe(200)
    expect((await result.json()).title).toBe('repo')
  }
  expect(calls).toBe(1)
})

test('malformed inputs and static routes fail before any upstream request', async () => {
  const get = createHandler(offline, echo)
  for (const path of ['/manual','/a/b?scale=3.01','/a/b?scale=1junk','/demo?title=%00',
    '/demo?scale=1e0','/demo?title=a&title=b','/demo?format=constructor','/demo?bad=x',
    '/demo?description='+'x'.repeat(351),'/demo?title=%zz','/a/%2F','/-owner/test']) {
    expect((await get(request(path))).status).toBe(400)
  }
  for (const path of ['/docs/start','/assets/file','/favicon.svg','/robots.txt','/sitemap.xml','/api/x','/a/b/c']) {
    expect((await get(request(path))).status).toBe(404)
  }
  expect((await get(request('/a','POST'))).status).toBe(405)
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
  const jobs = ['/a','/a','/b'].map(path => get(request(path)))
  expect((await get(request('/c'))).status).toBe(503)
  latch.resolve(Buffer.from('test'))
  for (const response of await Promise.all(jobs)) expect(response.status).toBe(200)
  expect((await get(request('/c'))).status).toBe(200)
})

test('production handler emits real PNG, cache and HEAD headers', async () => {
  const handle = createHandler(offline,render)
  const config = await handle(request('/api/config'))
  expect((await config.json()).formats.github.width).toBe(1280)
  const path = '/demo?format=github'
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
  const fresh = () => createHandler(async () => {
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
  for(const query of ['title=changed','owner=','url=','description=','format=banner','scale=2']){
    expect(await result('/author/repo?'+query)).not.toEqual(original)
  }
  expect(upstream).toBe(1)
  expect(renders).toBe(7)
  expect(store.size).toBe(8)
  for(const [url,response] of store){
    expect(url).toMatch(/^https:\/\/og\.amansanoj\.com\/\.cache\/[a-f0-9]{64}$/)
    expect(response.headers.get('cache-control')).toContain('max-age=300')
  }
})
