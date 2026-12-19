export function dynamic(path) {
  if (/^\/api(?:\/|$)/.test(path)) return true
  if (/^\/manual\/?$/.test(path)) return true
  if (/^\/(?:assets|_astro)(?:\/|$)/.test(path)) return false
  return /^\/[^/]+\/[^/]+\/?$/.test(path)
}
