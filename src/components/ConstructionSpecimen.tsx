import { useState } from "react";
import tokens from "@amansanoj/brand/tokens" with { type: "json" };
import { formats, type Format } from "../schema";
import { OG_CONFIG, computeArtwork, formatPaddingY, round } from "../geometry";

const COLORS = {
  bg: tokens.color.hex.dark.base.background,
  fg: tokens.color.hex.dark.base.text,
  muted: tokens.color.hex.dark.text["300"],
  lightPrimary: tokens.color.hex.light.base.primary,
  darkPrimary: tokens.color.hex.dark.base.primary,
  secondary: tokens.color.hex.dark.base.secondary,
} as const;

const FILL_BY_KEY = {
  lightPrimary: COLORS.lightPrimary,
  darkPrimary: COLORS.darkPrimary,
  secondary: COLORS.secondary,
  darkBackground: COLORS.bg,
  darkText: COLORS.fg,
} as const;

const FORMAT_KEYS = Object.keys(formats) as Format[];

export function ConstructionSpecimen() {
  const [format, setFormat] = useState<Format>("og");
  const spec = formats[format];
  const padX = OG_CONFIG.paddingX;
  const padY = formatPaddingY(format);
  const art = computeArtwork(spec.width, spec.height);
  const contentW = art.editorialWidth - padX * 2;
  const logoW = OG_CONFIG.lockup.logoWidth;
  const logoH = OG_CONFIG.lockup.logoHeight;
  const titleTopMin = padY + logoH + OG_CONFIG.typography.minHeaderGap + OG_CONFIG.typography.opticalClearance;
  const titleMaxH = spec.height - padY - titleTopMin;
  const pct = (value: number) => `${(value * 100).toFixed(2)}%`;

  // Extend SVG viewBox slightly above/below for crisp non-overlapping dimension annotations.
  const marginTop = 44;
  const marginBottom = 40;
  const viewW = spec.width;
  const viewH = spec.height + marginTop + marginBottom;

  return (
    <div className="not-prose my-6 rounded-lg border border-fd-border bg-fd-card p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-display text-sm font-semibold text-fd-foreground">
            Construction blueprint
          </p>
          <p className="text-xs text-fd-muted-foreground">
            Computed from renderer constants for {spec.label} ({spec.width} × {spec.height} px).
          </p>
        </div>
        <div
          className="inline-flex rounded-md border border-fd-border bg-fd-background p-0.5"
          role="group"
          aria-label="Publication format geometry"
        >
          {FORMAT_KEYS.map((key) => {
            const active = format === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setFormat(key)}
                className={`rounded-[5px] px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fd-ring ${
                  active
                    ? "bg-fd-accent text-fd-accent-foreground"
                    : "text-fd-muted-foreground hover:text-fd-foreground"
                }`}
              >
                {key === "og" ? "OG" : key === "banner" ? "Banner" : "GitHub"}
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-md border border-fd-border bg-fd-background p-2 sm:p-3">
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="h-auto w-full"
          role="img"
          aria-label={`${spec.label} construction diagram showing ${art.editorialWidth}px editorial area, ${art.artworkWidth}px artwork split into three rows, ${padX}px horizontal inset, ${padY}px vertical inset, and ${round(logoW)}x${round(logoH, 1)}px AS monogram`}
        >
          {/* Top dimension guides */}
          <g fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" className="text-fd-muted-foreground">
            <line x1="0" y1="26" x2={art.editorialWidth} y2="26" />
            <line x1="0" y1="18" x2="0" y2="34" />
            <line x1={art.editorialWidth} y1="18" x2={art.editorialWidth} y2="34" />
            <line x1={art.editorialWidth} y1="26" x2={spec.width} y2="26" />
            <line x1={spec.width} y1="18" x2={spec.width} y2="34" />
          </g>
          <g fontFamily="Geist Mono, ui-monospace, monospace" fontSize="22" textAnchor="middle" className="fill-fd-foreground">
            <text x={art.editorialWidth / 2} y="16">Editorial · {art.editorialWidth} px (5/8)</text>
            <text x={art.editorialWidth + art.artworkWidth / 2} y="16">Artwork · {art.artworkWidth} px (3/8)</text>
          </g>

          {/* Canvas */}
          <g transform={`translate(0, ${marginTop})`}>
            <rect x="0" y="0" width={spec.width} height={spec.height} fill={COLORS.bg} />

            {/* Artwork rectangles */}
            {art.rectangles.map((r) => (
              <rect
                key={r.id}
                x={r.x}
                y={r.y}
                width={r.width}
                height={r.height}
                fill={FILL_BY_KEY[r.colorKey]}
              />
            ))}

            {/* Artwork region annotations */}
            <g fontFamily="Geist Mono, ui-monospace, monospace" fontSize="21" textAnchor="middle">
              <text
                x={art.rectangles[0]!.x + art.rectangles[0]!.width / 2}
                y={art.rectangles[0]!.y + art.rectangles[0]!.height / 2 + 7}
                fill={COLORS.fg}
              >
                Navy · {art.rectangles[0]!.width}×{art.rectangles[0]!.height}
              </text>
              <text
                x={art.rectangles[1]!.x + art.rectangles[1]!.width / 2}
                y={art.rectangles[1]!.y + art.rectangles[1]!.height / 2 + 7}
                fill={COLORS.fg}
              >
                Neutral
              </text>
              <text
                x={art.rectangles[2]!.x + art.rectangles[2]!.width / 2}
                y={art.rectangles[2]!.y + art.rectangles[2]!.height / 2 + 7}
                fill={COLORS.bg}
              >
                Light
              </text>
              <text
                x={art.rectangles[3]!.x + art.rectangles[3]!.width / 2}
                y={art.rectangles[3]!.y + art.rectangles[3]!.height / 2 + 7}
                fill={COLORS.bg}
              >
                3/5 Blue
              </text>
              <text
                x={art.rectangles[4]!.x + art.rectangles[4]!.width / 2}
                y={art.rectangles[4]!.y + art.rectangles[4]!.height / 2 + 7}
                fill={COLORS.bg}
              >
                2/5 Gold
              </text>
            </g>

            {/* Safe area outline */}
            <rect
              x={padX}
              y={padY}
              width={contentW}
              height={spec.height - padY * 2}
              fill="none"
              stroke={COLORS.secondary}
              strokeWidth="2"
              strokeDasharray="8 6"
            />

            {/* Monogram footprint */}
            <rect
              x={padX}
              y={padY}
              width={logoW}
              height={logoH}
              fill={COLORS.darkPrimary}
              fillOpacity="0.22"
              stroke={COLORS.darkPrimary}
              strokeWidth="2"
            />
            <text
              x={padX + logoW + 14}
              y={padY + logoH / 2 + 7}
              fill={COLORS.darkPrimary}
              fontFamily="Geist Mono, ui-monospace, monospace"
              fontSize="20"
            >
              AS monogram · {logoW}×{round(logoH, 1)} (300:167)
            </text>

            {/* Minimum header gap band */}
            <rect
              x={padX}
              y={padY + logoH}
              width={contentW}
              height={OG_CONFIG.typography.minHeaderGap}
              fill={COLORS.secondary}
              fillOpacity="0.14"
            />
            <text
              x={padX + contentW / 2}
              y={padY + logoH + OG_CONFIG.typography.minHeaderGap / 2 + 6}
              fill={COLORS.secondary}
              fontFamily="Geist Mono, ui-monospace, monospace"
              fontSize="18"
              textAnchor="middle"
            >
              min header gap · {OG_CONFIG.typography.minHeaderGap} px
            </text>

            {/* Text fitting boundary */}
            <rect
              x={padX}
              y={titleTopMin}
              width={contentW - OG_CONFIG.typography.opticalClearance}
              height={titleMaxH}
              fill={COLORS.darkPrimary}
              fillOpacity="0.1"
              stroke={COLORS.darkPrimary}
              strokeWidth="1.5"
              strokeDasharray="5 5"
            />
            <text
              x={padX + contentW / 2}
              y={titleTopMin + titleMaxH / 2 - 6}
              fill={COLORS.fg}
              fontFamily="Instrument Sans, sans-serif"
              fontSize="28"
              fontWeight="600"
              textAnchor="middle"
            >
              Title, description and website area
            </text>
            <text
              x={padX + contentW / 2}
              y={titleTopMin + titleMaxH / 2 + 24}
              fill={COLORS.muted}
              fontFamily="Geist Mono, ui-monospace, monospace"
              fontSize="20"
              textAnchor="middle"
            >
              {contentW - OG_CONFIG.typography.opticalClearance} px max advance ({OG_CONFIG.typography.opticalClearance} px optical clearance)
            </text>
          </g>

          {/* Bottom dimension annotations */}
          <g fontFamily="Geist Mono, ui-monospace, monospace" fontSize="20" className="fill-fd-muted-foreground">
            <text x={padX} y={marginTop + spec.height + 28}>
              Safe inset: {padX} px X · {padY} px Y
            </text>
            <text x={spec.width - 6} y={marginTop + spec.height + 28} textAnchor="end">
              Rows: {art.rowHeights.join("/")} px · {art.exactIntegerGeometry ? "Exact integer grid" : "Rounded edges"}
            </text>
          </g>
        </svg>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-fd-border pt-4 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-fd-muted-foreground">Primary share</dt>
          <dd className="mt-0.5 font-mono font-medium text-fd-foreground tabular-nums">
            {pct(art.resolvedRatios.primaryShare)} (target 80%)
          </dd>
        </div>
        <div>
          <dt className="text-fd-muted-foreground">Secondary share</dt>
          <dd className="mt-0.5 font-mono font-medium text-fd-foreground tabular-nums">
            {pct(art.resolvedRatios.secondaryShare)} (target 20%)
          </dd>
        </div>
        <div>
          <dt className="text-fd-muted-foreground">Chromatic : neutral</dt>
          <dd className="mt-0.5 font-mono font-medium text-fd-foreground tabular-nums">
            {art.resolvedRatios.chromaticToNeutral.toFixed(2)}:1 (target 2:1)
          </dd>
        </div>
        <div>
          <dt className="text-fd-muted-foreground">Fibonacci scale (px)</dt>
          <dd className="mt-0.5 font-mono font-medium text-fd-foreground tabular-nums">
            {OG_CONFIG.spacingScale.slice(0, 6).join(", ")}
          </dd>
        </div>
      </dl>
    </div>
  );
}
