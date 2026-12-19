// Browser-safe contract shared by validation, the editor, and documentation.
export const formats = {
  og: { label: 'Open Graph', width: 1200, height: 630 },
  banner: { label: 'README banner', width: 1200, height: 400 },
  github: { label: 'GitHub social preview', width: 1280, height: 640 },
} as const

export type Format = keyof typeof formats

export const parameters = {
  format: { description: 'og (default), banner or github.' },
  lockup: { description: 'Repository name shown next to the monogram. Defaults to the repository name in GitHub mode. Leave empty to hide.', maxLength: 100 },
  title: { description: 'Display title. Defaults to the repository name in GitHub mode. Required for manual images.', maxLength: 120 },
  owner: { description: 'Repository owner metadata (legacy parameter). Preserved for API requests and backward compatibility.', maxLength: 60 },
  description: { description: 'Supporting text. Leave empty to hide the description.', maxLength: 350 },
  url: { description: 'Website label, never fetched. Leave empty to hide the homepage.', maxLength: 250 },
  scale: { description: 'PNG resolution multiplier from 0.1 to 3, up to two decimals. Default 1.' },
} as const

export const reserved = ['api', 'docs', 'assets', '_astro']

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
export function parseOptions(params: URLSearchParams) {
  const seen = new Set<string>()
  for (const [key, value] of params) {
    if ((!Object.hasOwn(parameters, key) && !['variant', 'reponame'].includes(key)) ||
        seen.has(key) || controls.test(value)) throw new Error('Invalid image parameters.')
    seen.add(key)
  }
  const format = params.get('format') ?? 'og'
  const raw = params.get('scale') ?? '1'
  const scale = Number(raw)
  if (!Object.hasOwn(formats, format) || !/^\d(?:\.\d{1,2})?$/.test(raw) ||
      scale < 0.1 || scale > 3) throw new Error('Invalid image parameters.')

  const fields: Partial<Record<'owner'|'lockup'|'title'|'description'|'url',string>> = {}
  for (const field of ['title', 'lockup', 'owner', 'description', 'url'] as const) {
    const value = params.get(field) ?? (field === 'title' ? params.get('reponame') : null)
    if (value === null) continue
    if (value.length > parameters[field].maxLength || (field === 'title' && !value.trim())) {
      throw new Error('Invalid ' + field + '.')
    }
    fields[field] = value.trim()
  }
  return { format: format as Format, scale, ...fields }
}
