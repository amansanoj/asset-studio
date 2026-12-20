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
  RocketLaunchIcon,
  SquaresFourIcon,
  TerminalWindowIcon,
  SlidersHorizontalIcon,
} from '@phosphor-icons/react'
import { formats, parameters, type PublicationFormat } from './schema'
import { OG_CONFIG, computeArtwork, formatPaddingY, round } from './geometry'
import { SITE_ORIGIN } from './seo-constants'

const icons = {
  BookOpen: BookOpenIcon,
  Code: CodeIcon,
  CursorClick: CursorClickIcon,
  Image: ImageIcon,
  Palette: PaletteIcon,
  RocketLaunch: RocketLaunchIcon,
  SquaresFour: SquaresFourIcon,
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
    const fallback = name === 'format'
      ? '`og`'
      : name === 'scale'
        ? '`1`'
        : name === 'theme'
          ? '`dark`'
          : name === 'variant'
            ? '`standard`'
            : name === 'output'
              ? '`png`'
              : name === 'size'
                ? '`1024` / `512` (maskable)'
                : '—'
    const max = 'maxLength' in def ? ` Up to ${def.maxLength} characters.` : ''
    rows.push(`| \`${name}\` | ${type} | ${fallback} | ${def.description}${max} |`)
  }
  return rows.join('\n')
}

function renderConstructionSpecimenMarkdown(): string {
  const rows = [
    '| Format | Canvas | Editorial / Artwork | Safe inset (X / Y) | Rows (px) | Primary / Secondary | Geometry |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const key of ['og', 'banner', 'github'] as PublicationFormat[]) {
    const spec = formats[key]
    const art = computeArtwork(spec.width, spec.height)
    const padY = formatPaddingY(key)
    const primaryPct = (art.resolvedRatios.primaryShare * 100).toFixed(2)
    const secondaryPct = (art.resolvedRatios.secondaryShare * 100).toFixed(2)
    rows.push(
      `| ${spec.label} (\`${key}\`) | \`${spec.width} × ${spec.height}\` | \`${art.editorialWidth} / ${art.artworkWidth} px\` | \`${OG_CONFIG.paddingX} / ${padY} px\` | \`${art.rowHeights.join(' / ')}\` | \`${primaryPct}% / ${secondaryPct}%\` | ${art.exactIntegerGeometry ? 'Exact integer grid' : 'Rounded row edges'} |`,
    )
  }
  const logoH = round(OG_CONFIG.lockup.logoHeight, 2)
  return [
    ...rows,
    '',
    `Monogram footprint: \`${OG_CONFIG.lockup.logoWidth} × ${logoH} px\` (\`300:167\`). Minimum header gap: \`${OG_CONFIG.typography.minHeaderGap} px\`. Optical clearance: \`${OG_CONFIG.typography.opticalClearance} px\`. Fibonacci spacing scale: \`${OG_CONFIG.spacingScale.join(', ')} px\`.`,
  ].join('\n')
}

export function expandComponentsToMarkdown(raw: string): string {
  return raw
    .replace(/^<Tab value="([^"]+)">$/gm, '**$1**\n')
    .replace(/^<\/?(?:Tabs|Tab|Steps|Step)\b[^>]*>$/gm, '')
    .replace(/^<Callout[^>]*title="([^"]+)"[^>]*>$/gm, '**$1**')
    .replace(/^<\/Callout>$/gm, '')
    .replace(/<Publications([^>]*)\/>/g, (_, attrs: string) =>
      Object.entries(formats).filter(([key]) => !attrs.includes('overview') || key === 'banner')
        .map(([key, f]) => `- [${f.label} (${f.width} × ${f.height})](${SITE_ORIGIN}/amansanoj/asset-studio?format=${key})`).join('\n'))
    .replace(/<ImageActions format="(\w+)"\s*\/>/g, '[Open live image](' + SITE_ORIGIN + '/amansanoj/asset-studio?format=$1)')
    .replace(/<ImageParameters\s*\/>/g, () => renderImageParametersMarkdown())
    .replace(/<ConstructionSpecimen\b[^>]*\/>/g, () => renderConstructionSpecimenMarkdown())
    .replace(/<\/?Cards\s*>/g, '')
    .replace(/<Card\b([^>]*)\/>/g, (_, attrs: string) => {
      const title = attrs.match(/title="([^"]*)"/)?.[1] ?? ''
      const description = attrs.match(/description="([^"]*)"/)?.[1] ?? ''
      const href = attrs.match(/href="([^"]*)"/)?.[1] ?? ''
      const label = href ? `[${title}](${href})` : title
      return description ? `- ${label}: ${description}` : `- ${label}`
    })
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

export const DOC_SECTIONS = [
  { slug: 'getting-started', title: 'Getting started', pages: ['', 'quickstart', 'playground'] },
  { slug: 'guides', title: 'Guides', pages: ['formats', 'application-icons', 'usage'] },
  { slug: 'reference', title: 'Reference', pages: ['design', 'api-reference', 'self-hosting'] },
] as const

export async function getSectionMarkdown(sectionSlug: string): Promise<string> {
  const section = DOC_SECTIONS.find((s) => s.slug === sectionSlug)
  if (!section) return ''
  const allowed = new Set<string>(section.pages)
  const pages = getOrderedPages().filter((p) => allowed.has(p.slugs.join('/')))
  const parts = await Promise.all(pages.map((p) => renderPageMarkdown(p)))
  return parts.join('\n\n---\n\n')
}

export async function getFullMarkdown(): Promise<string> {
  const pages = getOrderedPages()
  const parts = await Promise.all(pages.map((p) => renderPageMarkdown(p)))
  return parts.join('\n\n---\n\n') + '\n'
}
