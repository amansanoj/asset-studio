import { initialize, render as draw, type RenderInput } from '../src/render.js'
export type { RenderInput }

const file = (path: string) => Bun.file(new URL(import.meta.resolve(path)))
export async function render(input: RenderInput) {
  await initialize(async () => ({
    layout: await file('satori/layout.wasm').arrayBuffer(),
    raster: await file('@resvg/resvg-wasm/index_bg.wasm').arrayBuffer(),
    display: await file(
      '@fontsource/instrument-sans/files/instrument-sans-latin-600-normal.woff',
    ).arrayBuffer(),
    body: await file('@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff').arrayBuffer(),
    logo: await file('@amansanoj/brand/assets/logo.svg').text(),
  }))
  return Buffer.from(await draw(input))
}
