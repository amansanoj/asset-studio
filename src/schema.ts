// Browser-safe contract shared by validation, the editor, and documentation.
export const formats = {
  og: { label: 'Open Graph', width: 1200, height: 630 },
  banner: { label: 'README banner', width: 1200, height: 400 },
  github: { label: 'GitHub social preview', width: 1280, height: 640 },
  icon: { label: 'Application icon', width: 1024, height: 1024 },
} as const

export type Format = keyof typeof formats
export type PublicationFormat = Exclude<Format, 'icon'>

export const iconThemes = ['dark', 'light'] as const
export type AppIconTheme = typeof iconThemes[number]

export const iconVariants = ['standard', 'maskable'] as const
export type AppIconVariant = typeof iconVariants[number]

export const iconOutputs = ['png', 'svg'] as const
export type AppIconOutput = typeof iconOutputs[number]

export const iconSizes = [1024, 512, 192, 180] as const
export type AppIconSize = typeof iconSizes[number]

export const ICON_TITLE_MAX_LENGTH = 64

export const parameters = {
  format: { description: 'og (default), banner, github or icon.' },
  title: { description: 'Display title. Resolves from explicit override, first meaningful README H1 (text or image alt), then repository name. Required for manual images. Up to 64 characters for application icons.', maxLength: 120 },
  description: { description: 'Supporting text for publication formats. Leave empty to hide.', maxLength: 350 },
  url: { description: 'Website label for publication formats (protocol prefix stripped on render, never fetched). Leave empty to hide.', maxLength: 250 },
  scale: { description: 'PNG resolution multiplier for publication formats, from 0.1 to 3 (up to two decimals). Default 1.' },
  theme: { description: 'Application icon appearance: dark (default) or light.' },
  variant: { description: 'Application icon composition: standard (default) or maskable.' },
  output: { description: 'Application icon output format: png (default) or svg.' },
  size: { description: 'Application icon PNG dimensions in pixels: 1024, 512, 192 or 180. Default 1024 (standard) or 512 (maskable). Not valid with output=svg.' },
} as const

export const reserved = ['api', 'assets', '_astro', 'manual', 'icons']

export function validOwner(owner: string) {
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(owner) &&
    !owner.includes('--') && !reserved.includes(owner.toLowerCase())
}

export function validIdentifier(owner: string, repo: string) {
  return validOwner(owner) &&
    /^[a-z\d._-]{1,100}$/i.test(repo) && repo !== '.' && repo !== '..'
}

/** Accept only an identifier or an actual GitHub repository URL. */
export function parseRepository(input: string): string | null {
  const value = input.trim().replace(/^https?:\/\/(?:www\.)?github\.com\//i, '').replace(/\/$/, '')
  const [owner, repo, rest] = value.split('/')
  return owner && repo && rest === undefined && validIdentifier(owner, repo) ? value : null
}

export const controls = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufffd]/u

export type ParsedPublicationOptions = {
  format: PublicationFormat
  scale: number
  title?: string
  description?: string
  url?: string
}

export type ParsedIconOptions = {
  format: 'icon'
  theme: AppIconTheme
  variant: AppIconVariant
  output: AppIconOutput
  size: AppIconSize
  title?: string
}

export type ParsedOptions = ParsedPublicationOptions | ParsedIconOptions

export function parseOptions(params: URLSearchParams): ParsedOptions {
  const seen = new Set<string>()
  for (const [key, value] of params) {
    if (!Object.hasOwn(parameters, key) || seen.has(key) || controls.test(value)) {
      throw new Error('Invalid image parameters.')
    }
    seen.add(key)
  }
  const format = params.get('format') ?? 'og'
  if (!Object.hasOwn(formats, format)) throw new Error('Invalid image parameters.')

  if (format === 'icon') {
    for (const disallowed of ['scale', 'description', 'url']) {
      if (params.has(disallowed)) {
        throw new Error(`Parameter "${disallowed}" is not valid for application icons.`)
      }
    }
    const theme = params.get('theme') ?? 'dark'
    const variant = params.get('variant') ?? 'standard'
    const output = params.get('output') ?? 'png'
    if (!iconThemes.includes(theme as AppIconTheme)) throw new Error('Invalid theme.')
    if (!iconVariants.includes(variant as AppIconVariant)) throw new Error('Invalid variant.')
    if (!iconOutputs.includes(output as AppIconOutput)) throw new Error('Invalid output format.')
    const rawSize = params.get('size')
    if (output === 'svg' && rawSize !== null) {
      throw new Error('Parameter "size" is not valid with output=svg.')
    }
    const defaultSize: AppIconSize = variant === 'maskable' ? 512 : 1024
    let size: AppIconSize = defaultSize
    if (rawSize !== null) {
      if (!/^\d+$/.test(rawSize)) throw new Error('Invalid size.')
      const parsed = Number(rawSize)
      if (!iconSizes.includes(parsed as AppIconSize)) throw new Error('Invalid size.')
      size = parsed as AppIconSize
    }
    const result: ParsedIconOptions = {
      format: 'icon',
      theme: theme as AppIconTheme,
      variant: variant as AppIconVariant,
      output: output as AppIconOutput,
      size,
    }
    const rawTitle = params.get('title')
    if (rawTitle !== null) {
      const trimmed = rawTitle.trim()
      if (!trimmed || trimmed.length > ICON_TITLE_MAX_LENGTH) throw new Error('Invalid title.')
      result.title = trimmed
    }
    return result
  }

  for (const disallowed of ['theme', 'variant', 'output', 'size']) {
    if (params.has(disallowed)) {
      throw new Error(`Parameter "${disallowed}" is only valid with format=icon.`)
    }
  }
  const raw = params.get('scale') ?? '1'
  const scale = Number(raw)
  if (!/^\d(?:\.\d{1,2})?$/.test(raw) || scale < 0.1 || scale > 3) {
    throw new Error('Invalid image parameters.')
  }

  const fields: Partial<Record<'title' | 'description' | 'url', string>> = {}
  for (const field of ['title', 'description', 'url'] as const) {
    const value = params.get(field)
    if (value === null) continue
    if (value.length > parameters[field].maxLength || (field === 'title' && !value.trim())) {
      throw new Error('Invalid ' + field + '.')
    }
    fields[field] = value.trim()
  }
  return { format: format as PublicationFormat, scale, ...fields }
}

export function slugifyIconName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || 'app-icon'
}
