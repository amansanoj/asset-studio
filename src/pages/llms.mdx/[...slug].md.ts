import type { GetStaticPaths } from 'astro'
import { source } from '../../source'

export const getStaticPaths = (() => source.getPages().filter(page => page.slugs.length).map(page => ({
  params: { slug: page.slugs.join('/') },
  props: { page },
}))) satisfies GetStaticPaths

export async function GET({ props }: { props: ReturnType<typeof getStaticPaths>[number]['props'] }) {
  const { page } = props
  const markdown = await page.data.getText('processed')
  return new Response('# ' + page.data.title + '\n\n' + markdown, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
