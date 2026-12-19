export function dynamic(path) {
  if (/^\/api(?:\/|$)/.test(path)) return true
  if (/^\/(?:docs|assets|_astro)(?:\/|$)/.test(path)) return false
  if (/^\/[^/]+\.(?:svg|ico|png|js|css|xml|txt|json|woff2?|html)\/?$/i.test(path)) return false
  return /^\/[^/]+(?:\/[^/]+)?\/?$/.test(path)
}
