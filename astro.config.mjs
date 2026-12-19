import { defineConfig } from 'astro/config'
import sitemap from '@astrojs/sitemap'

export default defineConfig({
  site: 'https://og.amansanoj.com',
  integrations: [sitemap()],
  devToolbar: {enabled:false},
  vite: {worker:{format:'es'}}
})
