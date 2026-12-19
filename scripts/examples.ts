import { guides } from '../src/docs/pages.js'
import { parseOptions } from '../src/schema.js'
import { render } from './local.js'

// Keep the guides static even when the public image endpoint is unavailable.
const seen = new Set<string>()
for (const { sections } of guides) {
  for (const { preview, request } of sections) {
    if (!preview || !request || seen.has(preview)) continue
    const fields = parseOptions(new URL(request, 'https://og.amansanoj.com').searchParams)
    if (fields.format !== preview || !fields.title) throw Error('Invalid documentation example')
    const bytes = await render({ owner: '', description: '', url: '', ...fields, title: fields.title })
    await Bun.write('dist/example-' + preview + '.png', bytes)
    seen.add(preview)
  }
}
