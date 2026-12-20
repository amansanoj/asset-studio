import {
  initialize,
  render as draw,
  renderAppIcon as drawAppIcon,
  renderAppIconBundle as drawAppIconBundle,
  type AppIconInput,
  type RenderInput,
} from '../src/render.js'
export type { AppIconInput, RenderInput }

const file = (path: string) => Bun.file(new URL(import.meta.resolve(path)))

async function boot() {
  await initialize(async () => ({
    layout: await file('satori/layout.wasm').arrayBuffer(),
    raster: await file('@resvg/resvg-wasm/index_bg.wasm').arrayBuffer(),
    display: await file(
      '@fontsource/instrument-sans/files/instrument-sans-latin-600-normal.woff',
    ).arrayBuffer(),
    body: await file('@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff').arrayBuffer(),
    logo: await file('@amansanoj/brand/assets/logo.svg').text(),
  }))
}

export async function render(input: RenderInput) {
  await boot()
  return Buffer.from(await draw(input))
}

export async function renderAppIcon(input: Omit<AppIconInput, 'format'>) {
  await boot()
  const result = await drawAppIcon(input)
  return { ...result, bytes: Buffer.from(result.bytes) }
}

export async function renderAppIconBundle(title: string) {
  await boot()
  const result = await drawAppIconBundle(title)
  return { ...result, zip: Buffer.from(result.zip) }
}
