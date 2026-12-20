import { buttonVariants } from 'fumadocs-ui/components/ui/button'

// Keep the Brand text contrast target over the page surface on hover.
export const primaryAction = buttonVariants({ variant: 'primary', className: 'hover:not-disabled:bg-fd-primary/90' })

// Brand's specimen controls, shared by the Astro editor and React construction guide.
// These change a value within one view, so they are pressed buttons, not tab panels.
export const segments = 'inline-flex items-center gap-0.5 rounded-lg bg-fd-foreground/[0.045] p-0.5 ring-1 ring-inset ring-fd-border/70'
export const segment = [
  'inline-flex flex-1 items-center max-sm:min-h-9 justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150',
  'aria-pressed:bg-fd-background aria-pressed:text-fd-foreground aria-pressed:shadow-xs aria-pressed:ring-1 aria-pressed:ring-fd-primary/65',
  'aria-[pressed=false]:text-fd-muted-foreground aria-[pressed=false]:hover:text-fd-foreground aria-[pressed=false]:active:bg-fd-accent',
  'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fd-ring',
].join(' ')

export const field = [
  'min-w-0 min-h-9 rounded-md border border-fd-border bg-fd-background px-3 py-2 text-xs font-normal text-fd-foreground placeholder:text-fd-muted-foreground',
  'transition-colors duration-150 enabled:hover:border-fd-primary/50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fd-ring',
  'disabled:cursor-not-allowed disabled:bg-fd-muted disabled:text-fd-muted-foreground',
].join(' ')
