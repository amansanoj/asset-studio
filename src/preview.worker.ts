import { initialize, render, renderAppIcon, renderAppIconBundle, type AnyRenderInput, type AppIconLayoutSpec } from './render'
import raster from '@resvg/resvg-wasm/index_bg.wasm?url'
import layout from 'satori/layout.wasm?url'
import display from '@fontsource/instrument-sans/files/instrument-sans-latin-600-normal.woff?url'
import body from '@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff?url'
import logo from '@amansanoj/brand/assets/logo.svg?raw'

export type WorkerRequest =
  | { id: number; kind: 'render'; input: AnyRenderInput }
  | { id: number; kind: 'bundle'; title: string }

export type WorkerResponse =
  | { id: number; kind: 'render'; ok: true; bytes: ArrayBuffer; contentType: string; spec?: AppIconLayoutSpec }
  | { id: number; kind: 'bundle'; ok: true; zip: ArrayBuffer; slug: string }
  | { id: number; kind: 'render' | 'bundle'; ok: false; error?: string; fatal?: boolean }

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

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    try {
      await boot()
    } catch {
      const response: WorkerResponse = { id: data.id, kind: data.kind, ok: false, fatal: true }
      self.postMessage(response)
      return
    }
    if (data.kind === 'bundle') {
      const { zip, slug } = await renderAppIconBundle(data.title)
      const response: WorkerResponse = { id: data.id, kind: 'bundle', ok: true, zip: zip.buffer, slug }
      self.postMessage(response, { transfer: [zip.buffer] })
      return
    }
    if (data.input.format === 'icon') {
      const { bytes: out, contentType, spec } = await renderAppIcon(data.input)
      const response: WorkerResponse = {
        id: data.id,
        kind: 'render',
        ok: true,
        bytes: out.buffer,
        contentType,
        spec,
      }
      self.postMessage(response, { transfer: [out.buffer] })
      return
    }
    const result = await render(data.input)
    const response: WorkerResponse = {
      id: data.id,
      kind: 'render',
      ok: true,
      bytes: result.buffer,
      contentType: 'image/png',
    }
    self.postMessage(response, { transfer: [result.buffer] })
  } catch (error) {
    const response: WorkerResponse = {
      id: data.id,
      kind: data.kind,
      ok: false,
      error: error instanceof Error ? error.message : undefined,
    }
    self.postMessage(response)
  }
}
