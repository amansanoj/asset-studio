import { formats } from '../src/schema.js'
import { render, type RenderInput } from './local.js'

for (const format of Object.keys(formats) as RenderInput['format'][]) {
  const png = await render({ format, scale: 1, owner: 'amansanoj', lockup: 'brand', title: 'brand',
    description: 'Personal design system', url: 'brand.amansanoj.com' })
  await Bun.write('dist/example-' + format + '.png', png)
}
