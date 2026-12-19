import { createElement } from 'react'
import { getCollection } from 'astro:content'
import { loader } from 'fumadocs-core/source'
import { toFumadocsSource } from '@fumadocs/astro/source'
import { BookOpenIcon, CodeIcon, CursorClickIcon, ImageIcon, PaletteIcon, TerminalWindowIcon, SlidersHorizontalIcon } from '@phosphor-icons/react'

const icons = {
  BookOpen: BookOpenIcon,
  Code: CodeIcon,
  CursorClick: CursorClickIcon,
  Image: ImageIcon,
  Palette: PaletteIcon,
  TerminalWindow: TerminalWindowIcon,
  Sliders: SlidersHorizontalIcon,
}

export const source = loader(
  toFumadocsSource(await getCollection('docs'), await getCollection('meta')),
  {
    baseUrl: '/',
    icon(name) {
      if (!name || !Object.hasOwn(icons, name)) return undefined
      return createElement(icons[name as keyof typeof icons], { size: 16, weight: 'regular' })
    },
  },
)
