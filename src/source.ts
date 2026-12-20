import { createElement } from 'react'
import { getCollection } from 'astro:content'
import { loader } from 'fumadocs-core/source'
import { toFumadocsSource } from '@fumadocs/astro/source'
import {
  BookOpenIcon,
  CodeIcon,
  CursorClickIcon,
  ImageIcon,
  PaletteIcon,
  TerminalWindowIcon,
  SlidersHorizontalIcon,
} from '@phosphor-icons/react'
import { formats, parameters } from './schema'
import { SITE_ORIGIN } from './seo-constants'

const icons = {
  BookOpen: BookOpenIcon,
  Code: CodeIcon,
  CursorClick: CursorClickIcon,
  Image: ImageIcon,
  Palette: PaletteIcon,
  TerminalWindow: TerminalWindowIcon,
  Sliders: SlidersHorizontalIcon,
}

export const source = loader(
  toFumadocsSource(await getCollection('docs'), await getCollection('meta')),
  {
    baseUrl: '/',
    icon(name) {
      if (!name || !Object.hasOwn(icons, name)) return undefined
      return createElement(icons[name as keyof typeof icons], { size: 16, weight: 'regular' })
    },
  },
)

function renderImageParametersMarkdown(): string {
  const rows = [
    '| Parameter | Type | Default | Description |',
    '| --- | --- | --- | --- |',
  ]
  for (const [name, def] of Object.entries(parameters)) {
    const type = name === 'format'
      ? Object.keys(formats).map((k) => `\`${k}\``).join(' \\| ')
      : name === 'scale'
        ? 'number (`0.1` to `3`)'
        : 'string'
    const fallback = name === 'format' ? '`og`' : name === 'scale' ? '`1`' : '—'
    const max = 'maxLength' in def ? ` Up to ${def.maxLength} characters.` : ''
    rows.push(`| \`${name}\` | ${type} | ${fallback} | ${def.description}${max} |`)
  }
  return rows.join('\n')
}

export function expandComponentsToMarkdown(raw: string): string {
  return raw.replace(/<ImageParameters\s*\/>/g, () => renderImageParametersMarkdown())
}

/**
 * Return all documentation pages in authoritative navigation order
 * (matching content/docs/meta.json and the Fumadocs sidebar).
 */
export function getOrderedPages(): ReturnType<typeof source.getPages> {
  const allPages = source.getPages()
  const byUrl = new Map(allPages.map((p) => [p.url, p]))
  const ordered: ReturnType<typeof source.getPages> = []
  const seen = new Set<string>()

  const walk = (nodes: unknown[]) => {
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue
      const item = node as { type?: string; url?: string; children?: unknown[] }
      if (item.type === 'page' && item.url && byUrl.has(item.url) && !seen.has(item.url)) {
        ordered.push(byUrl.get(item.url)!)
        seen.add(item.url)
      } else if (Array.isArray(item.children)) {
        walk(item.children)
      }
    }
  }

  walk(source.getPageTree().children as unknown[])

  for (const page of allPages) {
    if (!seen.has(page.url)) ordered.push(page)
  }
  return ordered
}

export async function renderPageMarkdown(
  page: ReturnType<typeof source.getPages>[number],
): Promise<string> {
  const processed = await page.data.getText('processed')
  const expanded = expandComponentsToMarkdown(processed)
  const desc = page.data.description ? `\n\n${page.data.description}` : ''
  const urlPath = page.url.endsWith('/') ? page.url : `${page.url}/`
  return `# ${page.data.title} (${SITE_ORIGIN}${urlPath})${desc}\n\n${expanded}`
}

export async function getFullMarkdown(): Promise<string> {
  const pages = getOrderedPages()
  const parts = await Promise.all(pages.map((p) => renderPageMarkdown(p)))
  return parts.join('\n\n---\n\n') + '\n'
}
