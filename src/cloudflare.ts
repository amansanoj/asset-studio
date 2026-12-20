import { createHandler } from './api'
import { dynamic } from './routes.mjs'
import { initialize, render, renderAppIcon } from './render'
import layout from 'satori/layout.wasm'
import raster from '@resvg/resvg-wasm/index_bg.wasm'
import display from '@fontsource/instrument-sans/files/instrument-sans-latin-600-normal.woff'
import body from '@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff'
import logo from '@amansanoj/brand/assets/logo.svg'

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  ASSET_STUDIO_PROD_PUBLIC_METADATA_RO?: string
}

let handle: ReturnType<typeof createHandler> | undefined
let configuredToken: string | undefined

export default {
  async fetch(request: Request, env: Env) {
    if (!dynamic(new URL(request.url).pathname)) return env.ASSETS.fetch(request)
    const token = env.ASSET_STUDIO_PROD_PUBLIC_METADATA_RO?.trim() || undefined
    if (!handle || configuredToken !== token) {
      configuredToken = token
      handle = createHandler(
        fetch,
        async (input) => {
          await initialize(async () => ({ layout, raster, display, body, logo }))
          if (input.format === 'icon') {
            return (await renderAppIcon(input)).bytes
          }
          return render(input)
        },
        token,
        (caches as CacheStorage & { default: Cache }).default,
      )
    }
    return handle(request)
  },
}
