import { primaryAction } from './controls'
import { ArrowUpRightIcon, DownloadSimpleIcon } from '@phosphor-icons/react'
import { buttonVariants } from 'fumadocs-ui/components/ui/button'
import { formats, type PublicationFormat } from '../schema'

const keys: readonly PublicationFormat[] = ['og', 'banner', 'github']
const widest = Math.max(...keys.map(key => formats[key].width))

function ratio(width: number, height: number) {
  let a = width, b = height
  while (b) [a, b] = [b, a % b]
  return width / a + '∶' + height / a
}

export function Publications({ overview = false }: { overview?: boolean }) {
  return <div className="publications not-prose">
    <div className={overview ? 'cover' : 'comparison'}>
      {(overview ? ['banner'] as const : keys).map(key => {
        const { label, width, height } = formats[key]
        return <a key={key} href={'/amansanoj/asset-studio?format=' + key}>
          <span className="print">
            <img src={'/specimen-' + key + '.png'} width={width} height={height}
              style={{ width: overview ? '100%' : width / widest * 100 + '%' }}
              alt={'Open live ' + label + ' for Asset Studio'} />
          </span>
          <span>{label} <ArrowUpRightIcon aria-hidden /></span>
          <small>{width} × {height} · {ratio(width, height)}</small>
        </a>
      })}
    </div>
    {overview && <div className="publication-links">
      <a className={primaryAction} href="/playground/">Open playground</a>
      <a href="/formats/">Compare formats</a>
      <a href="/application-icons/">Application icons</a>
      <a href="/api-reference/">API reference</a>
    </div>}
  </div>
}

export function ImageActions({ format }: { format: PublicationFormat }) {
  const url = '/amansanoj/asset-studio?format=' + format
  return <div className="publication-links not-prose">
    <a className={buttonVariants({ variant: 'outline' })} href={url} download={'asset-studio-' + format + '.png'}>
      <DownloadSimpleIcon aria-hidden /> Download PNG
    </a>
    <a href={url}>Open live image <ArrowUpRightIcon aria-hidden /></a>
  </div>
}
