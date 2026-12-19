import { source } from '../source'
import { SITE_ORIGIN } from '../seo'

export const GET = () => new Response([
  '# Repo OG Generator', '',
  '- [Full documentation](' + SITE_ORIGIN + '/llms-full.txt)',
  '- [OpenAPI contract](' + SITE_ORIGIN + '/api/openapi.json)', '',
  ...source.getPages().map(page => '- [' + page.data.title + '](' + SITE_ORIGIN
    + '/llms.mdx/' + (page.slugs.join('/') || 'index') + '.md)'),
].join('\n') + '\n', {headers:{'Content-Type':'text/plain; charset=utf-8'}})
