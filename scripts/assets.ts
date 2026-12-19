import {writeFile} from 'node:fs/promises'
import {readdir} from 'node:fs/promises'
import {render, type RenderInput} from './local.js'

const defaults: RenderInput = {
  owner:'amansanoj', lockup:'repo-og-generator', title:'Repo OG Generator', format:'og', scale:1,
  description:'Social images for GitHub repositories', url:'og.amansanoj.com'
}
async function save(path:string, overrides:Partial<RenderInput>){
  await writeFile(path,await render({...defaults,...overrides}))
}
await save('.github/assets/banner.png',{format:'banner',description:'',url:''})
await save('.github/assets/github-social-preview.png',{format:'github'})
await save('public/og-home.png',{})
for (const file of (await readdir('content/docs')).filter(name => name.endsWith('.mdx') && !['index.mdx','playground.mdx'].includes(name))) {
  const frontmatter = (await Bun.file('content/docs/' + file).text()).split('---')[1]!
  const {title, description} = Bun.YAML.parse(frontmatter) as {title:string; description:string}
  const slug = file === 'quickstart.mdx' ? '' : file === 'api-reference.mdx' ? '-api' : '-' + file.slice(0,-4)
  await save('public/og-docs'+slug+'.png',{title,description,url:'og.amansanoj.com/docs'})
}
