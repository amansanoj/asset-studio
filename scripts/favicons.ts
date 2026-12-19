import tokens from '@amansanoj/brand/tokens' with { type: 'json' }
import { mkdir } from 'node:fs/promises'

const logo = await Bun.file(new URL(import.meta.resolve('@amansanoj/brand/assets/logo.svg'))).text()
await mkdir('dist/assets', { recursive: true })
for (const theme of ['light', 'dark'] as const) {
  await Bun.write('dist/assets/favicon-' + theme + '.svg',
    logo.replaceAll('fill="#263450"', 'fill="' + tokens.color.hex[theme].base.primary + '"'))
}
