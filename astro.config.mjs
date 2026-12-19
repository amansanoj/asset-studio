import { defineConfig } from 'astro/config'
import sitemap from '@astrojs/sitemap'
import { readFileSync } from 'node:fs'

// Read the same route expressions as Vercel, after excluding static assets.
const routes = JSON.parse(readFileSync('vercel.json','utf8')).routes
  .filter(route => route.dest === '/api/index')
  .map(route => new RegExp('^' + route.src + '$'))

export default defineConfig({
  site: 'https://og.amansanoj.com',
  integrations: [sitemap()],
  devToolbar: {enabled:false},
  server: {port: 3000, host: '0.0.0.0'},
  vite: {
    plugins: [{
      name: 'publication-api',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use(async (req,res,next) => {
          const url = new URL('http://localhost' + req.url)
          if (/^\/(?:src|node_modules|@[^/]+|_astro|_image|__astro)(?:\/|$)/.test(url.pathname)) return next()
          if (!routes.some(pattern => pattern.test(url.pathname))) return next()
          try {
            const {handle} = await server.ssrLoadModule('/src/api.ts')
            const output = await handle(new Request(url, {method:req.method}))
            res.writeHead(output.status,Object.fromEntries(output.headers))
            res.end(Buffer.from(await output.arrayBuffer()))
          } catch (error) { next(error) }
        })
      }
    }]
  }
})
