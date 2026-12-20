import { field, segment, segments } from './controls'
import { useState } from 'react'
import { formats, type PublicationFormat } from '../schema'
import { OG_CONFIG, computeArtwork, formatPaddingY, round } from '../geometry'

const pubFormats: readonly PublicationFormat[] = ['og', 'banner', 'github']
const layers = ['Grid', 'Safe area', 'Color'] as const
const percent = (value: number) => (value * 100).toFixed(2) + '%'

export function ConstructionSpecimen() {
  const [format, setFormat] = useState<PublicationFormat>('og')
  const [layer, setLayer] = useState<typeof layers[number]>('Grid')
  const { width, height, label } = formats[format]
  const { paddingX, typography, lockup, spacingScale } = OG_CONFIG
  const paddingY = formatPaddingY(format)
  const art = computeArtwork(width, height)
  const { editorialWidth, artworkWidth, resolvedRatios } = art
  const textWidth = editorialWidth - paddingX * 2
  const gap = typography.minHeaderGap
  const safe = layer === 'Safe area'

  return <figure className="blueprint not-prose">
    <div className="blueprint-tools">
      <div className={segments} role="group" aria-label="Construction layer">
        {layers.map(name => <button className={segment} key={name} type="button" aria-pressed={name === layer}
          onClick={() => setLayer(name)}>{name}</button>)}
      </div>
      <select className={field} aria-label="Publication format geometry" value={format}
        onChange={event => setFormat(event.target.value as PublicationFormat)}>
        {pubFormats.map((key) =>
          <option key={key} value={key}>{formats[key].label}</option>)}
      </select>
    </div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label + ' with ' + layer.toLowerCase() + ' guides'}>
      <image href={'/specimen-' + format + '.png'} width={width} height={height} />
      {layer === 'Grid' && <g stroke="var(--secondary)" strokeWidth="3">
        <line x1={editorialWidth} x2={editorialWidth} y2={height} />
        {art.rowHeights.slice(1).map((_, i) => {
          const y = art.rowHeights.slice(0, i + 1).reduce((a, b) => a + b)
          return <line key={y} x1={editorialWidth} x2={width} y1={y} y2={y} />
        })}
      </g>}
      {safe && <g fill="none" stroke="var(--secondary)" strokeWidth="3">
        <rect x={paddingX} y={paddingY} width={textWidth} height={height - paddingY * 2} strokeDasharray="10 8" />
        <rect x={paddingX} y={paddingY} width={lockup.logoWidth} height={lockup.logoHeight} />
        <rect x={paddingX} y={paddingY + lockup.logoHeight} width={textWidth} height={gap}
          fill="var(--secondary)" opacity=".25" />
      </g>}
      {layer === 'Color' && <>
        <rect width={editorialWidth} height={height} fill="var(--background-950)" opacity=".8" />
        {art.rectangles.filter(r => r.role === 'neutral').map(r =>
          <rect key={r.id} x={r.x} y={r.y} width={r.width} height={r.height} fill="var(--background-950)" opacity=".85" />)}
      </>}
    </svg>
    <figcaption aria-live="polite" aria-atomic="true">
      {layer === 'Grid' && <>
        <div className="measure" style={{ gridTemplateColumns: editorialWidth + 'fr ' + artworkWidth + 'fr' }}>
          <span>Text · {editorialWidth} px</span><span>Art · {artworkWidth} px</span>
        </div>
        <strong>{width} × {height} px</strong> · The three rows measure {art.rowHeights.join(' / ')} px.
        {art.exactIntegerGeometry ? ' Each row gets exactly one third.' : ' The middle row absorbs the extra pixel.'}
      </>}
      {safe && <>
        <strong>{paddingX} px across · {paddingY} px down</strong>
        <p>The {lockup.logoWidth} × {round(lockup.logoHeight)} px monogram sits inside the inset.
          The gold band reserves {gap} px below it. Each line has {textWidth} px,
          including {typography.opticalClearance} px for overhanging letters.</p>
        <p>Spacing in pixels · {spacingScale.join(' → ')}</p>
      </>}
      {layer === 'Color' && <>
        <div className="shares" aria-hidden><span style={{ width: percent(resolvedRatios.primaryShare) }} /></div>
        <strong>Blue {percent(resolvedRatios.primaryShare)} · Gold {percent(resolvedRatios.secondaryShare)}</strong>
        <p>Count only the top and bottom rows. Together they cover {resolvedRatios.chromaticToNeutral.toFixed(2)} times the neutral area.</p>
      </>}
    </figcaption>
  </figure>
}
