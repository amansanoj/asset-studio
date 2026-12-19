// Browser-safe contract shared by validation, the editor, and documentation.
export const formats = {
  og: { label: 'Open Graph', width: 1200, height: 630 },
  banner: { label: 'README banner', width: 1200, height: 400 },
  github: { label: 'GitHub social preview', width: 1280, height: 640 },
} as const

export type Format = keyof typeof formats

export const parameters = {
  format: { description: 'og (default), banner or github.' },
  title: { description: 'Repository name by default. Required for manual images.', maxLength: 120 },
  owner: { description: 'Owner label. Leave empty to hide the login.', maxLength: 60 },
  description: { description: 'Supporting text. Leave empty to hide the description.', maxLength: 350 },
  url: { description: 'Website label, never fetched. Leave empty to hide the homepage.', maxLength: 250 },
  scale: { description: 'PNG resolution multiplier from 0.1 to 3, up to two decimals. Default 1.' },
} as const

export const reserved = ['api', 'docs', 'assets', '_astro', '_vercel']

export function validIdentifier(owner: string, repo: string) {
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(owner) &&
    !owner.includes('--') && !reserved.includes(owner.toLowerCase()) &&
    /^[a-z\d._-]{1,100}$/i.test(repo) && repo !== '.' && repo !== '..'
}

/** Accept only an identifier or an actual GitHub repository URL. */
export function parseRepository(input: string): string | null {
  const value = input.trim().replace(/^https?:\/\/(?:www\.)?github\.com\//i, '').replace(/\/$/, '')
  const [owner, repo, rest] = value.split('/')
  return owner && repo && rest === undefined && validIdentifier(owner, repo) ? value : null
}
