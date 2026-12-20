import type { ReactNode } from 'react'
import { CaretDownIcon, FrameCornersIcon } from '@phosphor-icons/react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from 'fumadocs-ui/components/ui/collapsible'
import { buttonVariants } from 'fumadocs-ui/components/ui/button'

export function Inspector({ children }: { children: ReactNode }) {
  return <Collapsible id="inspector" className="group mt-5 border-y border-fd-border py-1">
    <CollapsibleTrigger className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'w-full' })}>
      <FrameCornersIcon size={16} aria-hidden /> Inspect PNG metadata
      <CaretDownIcon size={16} aria-hidden className="ml-auto transition-transform group-data-[open]:rotate-180" />
    </CollapsibleTrigger>
    {/* The editor writes measurements even while the panel is closed. */}
    <CollapsibleContent keepMounted>{children}</CollapsibleContent>
  </Collapsible>
}
