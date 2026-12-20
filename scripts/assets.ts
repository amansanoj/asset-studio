import { writeFile, readdir } from 'node:fs/promises'
import { render, type RenderInput } from './local.js'

const defaults: RenderInput = {
  title: 'OG Studio',
  format: 'og',
  scale: 1,
  description: 'Generate Open Graph images, README banners, GitHub social previews and application icons from public repositories or custom content.',
  url: 'og.amansanoj.com',
}

async function save(path: string, overrides: Partial<RenderInput>) {
  await writeFile(path, await render({ ...defaults, ...overrides }))
}

await save('public/og-home.png', {})

for (const file of (await readdir('content/docs')).filter((name) => name.endsWith('.mdx') && name !== 'index.mdx')) {
  const frontmatter = (await Bun.file('content/docs/' + file).text()).split('---')[1]!
  const { title, description } = Bun.YAML.parse(frontmatter) as { title: string; description: string }
  const slug = file === 'quickstart.mdx' ? '' : file === 'api-reference.mdx' ? '-api' : '-' + file.slice(0, -4)
  await save('public/og-docs' + slug + '.png', { title, description, url: 'og.amansanoj.com' })
}
