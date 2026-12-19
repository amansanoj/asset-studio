import { initialize, render, type RenderInput } from './render'
import raster from '@resvg/resvg-wasm/index_bg.wasm?url'
import layout from 'satori/layout.wasm?url'
import display from '@fontsource/instrument-sans/files/instrument-sans-latin-600-normal.woff?url'
import body from '@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff?url'
import logo from '@amansanoj/brand/assets/logo.svg?raw'

async function bytes(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw Error('Asset unavailable')
  return response.arrayBuffer()
}

function boot() {
  return initialize(async () => {
    const [a, b, c, d] = await Promise.all([layout, raster, display, body].map(bytes))
    return { layout: a, raster: b, display: c, body: d, logo }
  })
}

self.onmessage = async ({ data }: MessageEvent<RenderInput>) => {
  try {
    await boot()
    const result = await render(data)
    self.postMessage(result.buffer, { transfer: [result.buffer] })
  } catch {
    self.postMessage(null)
  }
}
