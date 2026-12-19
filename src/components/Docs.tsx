import type { ReactNode } from 'react'
import { useFumadocsLoader, type SerializedPageTree } from 'fumadocs-core/source/client'
import type { TOCItemType } from 'fumadocs-core/toc'
import { RootProvider } from 'fumadocs-ui/provider/astro'
import { DocsLayout } from 'fumadocs-ui/layouts/spacious'
import { DocsPage, DocsTitle, DocsDescription, EditOnGitHub, MarkdownCopyButton, ViewOptionsPopover } from 'fumadocs-ui/layouts/spacious/page'
import { BrandLogo } from './BrandLogo'
import { GitHubIcon } from './GitHubIcon'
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
      <DocsLayout tree={data.tree} links={[{
        type: 'icon',
        label: 'GitHub',
        text: 'GitHub',
        icon: <GitHubIcon />,
        url: 'https://github.com/amansanoj/repo-og-generator',
        external: true,
      }]} nav={{
        url: '/',
        title: <span className="inline-flex items-center gap-2 font-display font-semibold tracking-tight text-fd-foreground">
          <BrandLogo className="h-3.5 w-auto text-fd-primary" />
          <span className="truncate">Repo OG Generator</span>
        </span>,
      }}>
        <DocsPage full={full} toc={toc}
          breadcrumb={{ enabled: !full }}
          footer={{ enabled: !full }}
          tableOfContent={{ enabled: !full, style: 'clerk' }}
          tableOfContentPopover={{ enabled: !full }}>
          <div className={full ? undefined : 'flex flex-col gap-3 border-b border-fd-border pb-4 sm:flex-row sm:items-start sm:justify-between'}>
            <div className="min-w-0 flex-1 space-y-1.5">
              <DocsTitle>{title}</DocsTitle>
              <DocsDescription className="mb-0">{description}</DocsDescription>
            </div>
            {markdownUrl && githubUrl && <div className="flex shrink-0 items-center gap-1.5 sm:pt-1">
              <MarkdownCopyButton markdownUrl={markdownUrl} />
              <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl} />
            </div>}
          </div>
          {children}
          {githubUrl && <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-fd-border pt-5 text-xs text-fd-muted-foreground"><EditOnGitHub href={githubUrl} /></div>}
        </DocsPage>
      </DocsLayout>
    </RootProvider>
  )
}
