import type { ReactNode } from 'react'
import { useFumadocsLoader, type SerializedPageTree } from 'fumadocs-core/source/client'
import type { TOCItemType } from 'fumadocs-core/toc'
import { RootProvider } from 'fumadocs-ui/provider/astro'
import { DocsLayout } from 'fumadocs-ui/layouts/spacious'
import { DocsPage, DocsTitle, DocsDescription, EditOnGitHub, MarkdownCopyButton, ViewOptionsPopover } from 'fumadocs-ui/layouts/spacious/page'
import logo from '@amansanoj/brand/assets/logo.svg?raw'
import SearchDialog from './Search'

interface Props {
  pathname: string
  tree: SerializedPageTree
  title: string
  description?: string
  toc?: TOCItemType[]
  full?: boolean
  githubUrl?: string
  markdownUrl?: string
  children?: ReactNode
}

export function Docs({ pathname, tree, title, description, toc, full, githubUrl, markdownUrl, children }: Props) {
  const data = useFumadocsLoader({ tree })

  return (
    <RootProvider pathname={pathname} navigate={url => location.assign(url)} search={{ SearchDialog }}>
      <DocsLayout tree={data.tree} githubUrl="https://github.com/amansanoj/repo-og-generator" nav={{
        url: '/',
        title: <span className="inline-flex items-center gap-2 font-display font-semibold">
          <span aria-hidden="true" className="w-7 shrink-0 text-fd-primary [&>svg]:w-full [&>svg]:h-auto" dangerouslySetInnerHTML={{ __html: logo.replaceAll('#263450', 'currentColor') }} />
          Repo OG Generator
        </span>,
      }}>
        <DocsPage full={full} toc={toc}
          breadcrumb={{ enabled: !full }}
          footer={{ enabled: !full }}
          tableOfContent={{ enabled: !full, style: 'clerk' }}
          tableOfContentPopover={{ enabled: !full }}>
          <div className={full ? undefined : 'flex flex-col gap-3 border-b border-fd-border pb-4 sm:flex-row sm:justify-between'}>
            <div className="min-w-0">
              <DocsTitle>{title}</DocsTitle>
              <DocsDescription className="mb-0">{description}</DocsDescription>
            </div>
            {markdownUrl && githubUrl && <div className="flex shrink-0 items-start gap-1.5 sm:pt-1">
              <MarkdownCopyButton markdownUrl={markdownUrl} />
              <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl} />
            </div>}
          </div>
          {children}
          {githubUrl && <div className="mt-8"><EditOnGitHub href={githubUrl} /></div>}
        </DocsPage>
      </DocsLayout>
    </RootProvider>
  )
}
