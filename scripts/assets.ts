import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { REFERENCE_APP_ICONS } from '../src/geometry.js'
import { render, renderAppIcon, type RenderInput } from './local.js'

const defaults: RenderInput = {
  title: 'Asset Studio',
  format: 'og',
  scale: 1,
  description: 'Generate publication images and application icons using the Aman Sanoj design system.',
  url: 'studio.amansanoj.com',
}

async function save(path: string, overrides: Partial<RenderInput>) {
  await writeFile(path, await render({ ...defaults, ...overrides }))
}

await save('public/og-home.png', {})
await save('public/specimen-og.png', { format: 'og' })
await save('public/specimen-banner.png', { format: 'banner' })
await save('public/specimen-github.png', { format: 'github' })
await mkdir('.github/assets', { recursive: true })
await save('.github/assets/github-social-preview.png', { format: 'github' })

for (const file of (await readdir('content/docs')).filter((name) => name.endsWith('.mdx') && name !== 'index.mdx')) {
  const frontmatter = (await Bun.file('content/docs/' + file).text()).split('---')[1]!
  const { title, description } = Bun.YAML.parse(frontmatter) as { title: string; description: string }
  const slug = file === 'quickstart.mdx' ? '' : file === 'api-reference.mdx' ? '-api' : '-' + file.slice(0, -4)
  await save('public/og-docs' + slug + '.png', { title, description, url: 'studio.amansanoj.com' })
}

// Dogfooded Asset Studio application icons (dark default + light variants)
await mkdir('public/icons', { recursive: true })
await writeFile(
  'public/apple-touch-icon.png',
  (await renderAppIcon({ title: 'Asset Studio', theme: 'dark', variant: 'standard', output: 'png', size: 180 })).bytes,
)
for (const theme of ['dark', 'light'] as const) {
  for (const size of [192, 512] as const) {
    await writeFile(
      `public/icons/asset-studio-${theme}-${size}.png`,
      (await renderAppIcon({ title: 'Asset Studio', theme, variant: 'standard', output: 'png', size })).bytes,
    )
  }
  await writeFile(
    `public/icons/asset-studio-${theme}-maskable-512.png`,
    (await renderAppIcon({ title: 'Asset Studio', theme, variant: 'maskable', output: 'png', size: 512 })).bytes,
  )
}

// Reference family application icon specimens
await mkdir('public/specimens/icons', { recursive: true })
for (const ref of REFERENCE_APP_ICONS) {
  for (const theme of ['dark', 'light'] as const) {
    await writeFile(
      `public/specimens/icons/${ref.slug}-${theme}-512.png`,
      (await renderAppIcon({ title: ref.name, theme, variant: 'standard', output: 'png', size: 512 })).bytes,
    )
  }
  await writeFile(
    `public/specimens/icons/${ref.slug}-dark-maskable-512.png`,
    (await renderAppIcon({ title: ref.name, theme: 'dark', variant: 'maskable', output: 'png', size: 512 })).bytes,
  )
}
