import {writeFile} from 'node:fs/promises'
import {guides} from '../src/docs/pages.js'
import {render, type RenderInput} from '../src/render.js'

const defaults: RenderInput = {
  owner:'amansanoj', title:'Repo OG Generator', format:'og', scale:1,
  description:'Publication images for GitHub repositories', url:'og.amansanoj.com'
}
async function save(path:string, overrides:Partial<RenderInput>){
  await writeFile(path,await render({...defaults,...overrides}))
}
await save('.github/assets/banner.png',{format:'banner',description:'',url:''})
await save('.github/assets/github-social-preview.png',{format:'github'})
await save('public/og-home.png',{})
for (const {slug,title,description} of guides){
  await save('public/og-docs'+(slug?'-'+slug:'')+'.png',{title,description,url:'og.amansanoj.com/docs'})
}
