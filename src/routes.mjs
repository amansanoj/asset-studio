export function dynamic(path) {
  if (/^\/api\/(?:openapi|search)\.json$/.test(path)) return false
  if (/^\/api(?:\/|$)/.test(path)) return true
  if (/^\/manual\/?$/.test(path)) return true
  if (/^\/(?:assets|_astro|icons)(?:\/|$)/.test(path)) return false
  return /^\/[^/]+\/[^/]+\/?$/.test(path)
}
