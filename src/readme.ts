import { controls, parameters } from './schema.js'

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
}

function decodeEntities(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39|#x27);/gi, (match) => ENTITIES[match.toLowerCase()] ?? match)
}

function extractInlineText(raw: string): string {
  let text = raw
  // Remove inline HTML comments.
  text = text.replace(/<!--[\s\S]*?-->/g, ' ')
  // Replace Markdown images with their alt text (never fetch URLs).
  text = text.replace(/!\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, ' $1 ')
  // Replace Markdown links with their label text.
  text = text.replace(/\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, ' $1 ')
  // Replace HTML <img> tags with their alt attribute text (never fetch src).
  text = text.replace(/<img\b[^>]*>/gi, (tag) => {
    const altMatch = tag.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    const alt = altMatch ? (altMatch[1] ?? altMatch[2] ?? altMatch[3] ?? '') : ''
    return ' ' + alt + ' '
  })
  // Strip any remaining HTML tags.
  text = text.replace(/<[^>]+>/g, ' ')
  // Strip common inline Markdown formatting delimiters without altering casing.
  text = text.replace(/`([^`]*)`/g, '$1')
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1')
  text = text.replace(/__([^_]+)__/g, '$1')
  text = text.replace(/~~([^~]+)~~/g, '$1')
  text = text.replace(/\*([^*]+)\*/g, '$1')
  text = text.replace(/(?<!\w)_([^_]+)_(?!\w)/g, '$1')
  // Decode basic HTML entities, remove control chars, normalize whitespace.
  text = decodeEntities(text)
    .split(controls)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, parameters.title.maxLength)
    .replace(/[\ud800-\udbff]$/, '')
  return text
}

/**
 * Extract the first meaningful H1 heading from a README source string.
 * Supports ATX `# Heading`, Setext `===`, and HTML `<h1>...</h1>` headings,
 * including Markdown/HTML images using their `alt` text.
 * Ignores YAML frontmatter, HTML comments, fenced code blocks, and indented code blocks.
 * Never fetches embedded image URLs. Preserves authored casing and punctuation.
 */
export function extractReadmeTitle(source: string): string | null {
  if (!source) return null
  // Strip leading YAML frontmatter if present.
  let content = source.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '')
  const lines = content.split(/\r?\n/)

  let fence: { char: string; len: number } | null = null
  let inComment = false
  let htmlBuffer: string | null = null

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]!

    // Handle active HTML comment blocks.
    if (inComment) {
      const end = line.indexOf('-->')
      if (end === -1) continue
      line = line.slice(end + 3)
      inComment = false
    }

    // Strip complete single-line HTML comments; track unclosed comment start.
    line = line.replace(/<!--[\s\S]*?-->/g, '')
    const commentStart = line.indexOf('<!--')
    if (commentStart !== -1) {
      line = line.slice(0, commentStart)
      inComment = true
    }

    // Handle active fenced code blocks.
    if (fence) {
      const closeMatch = line.match(new RegExp(`^ {0,3}${fence.char}{${fence.len},}[ \\t]*$`))
      if (closeMatch) fence = null
      continue
    }

    const openMatch = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (openMatch) {
      fence = { char: openMatch[1]![0]!, len: openMatch[1]!.length }
      continue
    }

    // Accumulate multi-line HTML <h1>...</h1>.
    if (htmlBuffer !== null) {
      htmlBuffer += ' ' + line
      const closeIdx = htmlBuffer.search(/<\/h1\s*>/i)
      if (closeIdx !== -1) {
        const inner = htmlBuffer.slice(0, closeIdx)
        htmlBuffer = null
        const title = extractInlineText(inner)
        if (title) return title
      }
      continue
    }

    // Ignore indented code blocks (4+ spaces or leading tab).
    if (/^(?: {4}|\t)/.test(line)) continue

    // 1. ATX H1 heading: single `#` followed by whitespace.
    const atxMatch = line.match(/^ {0,3}#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/)
    if (atxMatch) {
      const title = extractInlineText(atxMatch[1]!)
      if (title) return title
      continue
    }

    // 2. HTML <h1>...</h1> heading (single or multi-line).
    const htmlOpen = line.match(/<h1\b[^>]*>/i)
    if (htmlOpen && htmlOpen.index !== undefined) {
      const afterOpen = line.slice(htmlOpen.index + htmlOpen[0].length)
      const closeIdx = afterOpen.search(/<\/h1\s*>/i)
      if (closeIdx !== -1) {
        const title = extractInlineText(afterOpen.slice(0, closeIdx))
        if (title) return title
      } else {
        htmlBuffer = afterOpen
      }
      continue
    }

    // 3. Setext H1 heading: non-empty line followed by `===`.
    if (line.trim() && i + 1 < lines.length && /^ {0,3}=+[ \t]*$/.test(lines[i + 1]!)) {
      const title = extractInlineText(line)
      if (title) return title
      i++
    }
  }

  return null
}
