// Adapted from amansanoj/brand docs/src/lib/og.ts at 5d297ccf275963936a8b8fe20b2a531c6a75c94a.
// Upstream owns publication proportions, line scoring, fonts and construction metadata.
// Repository fields, overflow decisions and scaled integer pixel geometry live here.
import satori, {init} from "satori/standalone";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import tokens from "@amansanoj/brand/tokens" with { type: "json" };
import { formats } from "./schema.js";


export interface RenderInput {
  format: keyof typeof formats;
  title: string;
  description: string;
  owner: string;
  lockup?: string;
  url: string;
  scale: number;
}

/**
 * Mathematical foundation for @amansanoj/brand publication covers:
 * - Content : Graphic width ratio = 5:3 (Fibonacci)
 *   - 1200×630 → 750px : 450px (exact integer pixels)
 *   - 1280×640 → 800px : 480px (exact integer pixels)
 *   - 1200×400 → 750px : 450px (exact integer pixels)
 * - Graphic vertical subdivisions = 1:1:1 (three equal rows; 210px on 630px canvas)
 * - Middle row neutral split = 1:1 (dark background : light neutral)
 * - Bottom row chromatic split = 3:2 (dark primary : secondary gold)
 * - Resulting ideal area ratios inside graphic (exact at 1200×630):
 *   - Navy : Light Blue : Gold = 5 : 3 : 2
 *   - Primary : Secondary chromatic = 4 : 1 (80% : 20% Pareto)
 *   - Chromatic : Neutral = 2 : 1
 *   - Dark neutral : Light neutral = 1 : 1
 * - Spacing system = Fibonacci multiples of 8px: [8, 16, 24, 40, 64, 104, 168, 272]
 * - Typography = Instrument Sans Semibold (display) & Geist Medium (identity/subtitle)
 *   using 8px grid-aligned display tiers and a 4:3 line-cost for title fitting.
 */
export const OG_CONFIG = {
  // Exact Fibonacci 5:3 content-to-graphic ratio (5 / (5 + 3) = 0.625)
  editorialRatio: 5 / 8,
  spacingScale: [8, 16, 24, 40, 64, 104, 168, 272] as const,
  paddingX: 64, // 8 × 8 (Fibonacci 8)
  artworkRows: 3,
  middleNeutralSplit: 0.5, // 1:1
  bottomPrimarySplit: 0.6, // 3:2
  lockup: {
    // Width is 5/4 of the perimeter padding; preserve the native 300:167 geometry.
    logoWidth: 80,
    logoHeight: (80 * 167) / 300,
    gap: 16, // 2 × 8
    packageFontSize: 40, // 5 × 8
    packageLineHeight: 1.12,
    packageFontWeight: 500 as const,
    packageLetterSpacing: "-0.02em",
  },
  typography: {
    titleCandidates: [96, 88, 80, 72, 64, 56, 48] as const, // 8px grid-aligned tiers
    titleFontWeight: 600 as const,
    titleLineHeight: 1.02,
    titleLetterSpacing: "-0.035em",
    secondLineCost: 4 / 3, // Perfect fourth: two lines must earn their additional complexity.
    opticalClearance: 4, // Allow glyphs to overhang their measured advance.
    minHeaderGap: 40, // 5 × 8; protects short publication formats.
  },
} as const;
type LoadedFont = {
  name: string;
  data: ArrayBuffer;
  weight: 500 | 600;
  style: "normal";
};

export interface Resources {
  layout: WebAssembly.Module | ArrayBuffer;
  raster: WebAssembly.Module | ArrayBuffer;
  display: ArrayBuffer;
  body: ArrayBuffer;
  logo: string;
}
let fonts: LoadedFont[];
let logo: string;
let ready: Promise<void> | undefined;

// An isolate owns one layout engine and rasterizer. Concurrent jobs share startup.
export function initialize(load: () => Promise<Resources>) {
  return ready ??= load().then(async assets => {
    await Promise.all([init(assets.layout), initWasm(assets.raster)]);
    fonts = [
      {name:"Instrument Sans", data:assets.display, weight:600, style:"normal"},
      {name:"Geist", data:assets.body, weight:500, style:"normal"},
    ];
    logo = assets.logo;
  });
}
const cachedLogoDataUris = new Map<string, string>();

// Precomputed CRC32 table for portable deterministic PNG tEXt chunk injection (zero deps)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function joinBytes(parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((n,p) => n+p.length,0));
  let offset=0;
  for (const part of parts) {
    result.set(part,offset);
    offset+=part.length;
  }
  return result;
}

function createTextChunk(keyword: string, text: string) {
  const payload = new TextEncoder().encode("tEXt" + keyword + "\0" + text);
  const chunk = new Uint8Array(payload.length+8);
  const view = new DataView(chunk.buffer);
  view.setUint32(0,payload.length-4);
  chunk.set(payload,4);
  view.setUint32(payload.length+4,crc32(payload));
  return chunk;
}

export interface RectSpec {
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
}

export interface ArtworkRectangle extends RectSpec {
  id: string;
  role: "primary" | "secondary" | "neutral";
  colorKey:
    | "lightPrimary"
    | "darkPrimary"
    | "secondary"
    | "darkBackground"
    | "darkText";
}

const PNG_MAGIC = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function hexToRgbTuple(hex: string): readonly [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ] as const;
}

/**
 * Inserts deterministic, non-visible PNG tEXt metadata chunks immediately before
 * the first IDAT chunk for maximum compatibility with ExifTool and strict PNG readers.
 * Leaves IDAT and IEND bytes untouched — zero re-encoding.
 */
function embedConstructionMetadata(
  png: Uint8Array,
  entries: Record<string, string>,
) {
  if (!PNG_MAGIC.every((v,i) => png[i] === v)) {
    throw new Error("Invalid PNG structure: bad signature");
  }
  let offset = 8;
  let firstIdatOffset = -1;
  while (offset + 12 <= png.length) {
    const len = new DataView(png.buffer,png.byteOffset).getUint32(offset);
    const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    if (offset === 8 && type !== "IHDR") {
      throw new Error("Invalid PNG structure: IHDR must be first chunk");
    }
    if (type === "IDAT") {
      firstIdatOffset = offset;
      break;
    }
    if (type === "IEND") break;
    offset += 12 + len;
  }
  if (firstIdatOffset === -1) {
    throw new Error("Invalid PNG structure: missing IDAT chunk");
  }
  const chunks = Object.entries(entries).map(([k, v]) => createTextChunk(k, v));
  return joinBytes([
    png.subarray(0, firstIdatOffset),
    ...chunks,
    png.subarray(firstIdatOffset),
  ]);
}

function loadLogoDataUri(fillColor: string): string {
  const existing = cachedLogoDataUris.get(fillColor);
  if (existing) return existing;
  const raw = logo;
  const tinted = raw.replace(/fill="(?!none")[^"]*"/g, `fill="${fillColor}"`);
  const uri = `data:image/svg+xml;base64,${btoa(tinted)}`;
  cachedLogoDataUris.set(fillColor, uri);
  return uri;
}

/** Measure unwrapped line boxes using the same renderer, font and tracking as the final image. */
async function measureLines(
  texts: readonly string[],
  font: LoadedFont,
  size: number,
  lineHeight: number,
  letterSpacing: string,
): Promise<Map<string, { width: number; height: number }>> {
  const measurements = new Map<string, { width: number; height: number }>();
  const width = 4096; // Measurement surface only; never part of the publication canvas.
  await satori(
    {
      type: "div",
      props: {
        style: {
          display: "flex",
          width,
          flexDirection: "column",
          alignItems: "flex-start",
        },
        children: texts.map((text) => ({
          type: "div",
          props: {
            style: {
              display: "flex",
              whiteSpace: "nowrap",
              flexShrink: 0,
              fontFamily: font.name,
              fontWeight: font.weight,
              fontSize: size,
              lineHeight,
              letterSpacing,
            },
            children: text,
          },
        })),
      },
    } as Parameters<typeof satori>[0],
    {
      width,
      fonts: [font],
      embedFont: false, // Layout probes need advances only. Emit outlines once, in the final SVG.
      onNodeDetected(node) {
        if (node.textContent !== undefined) {
          measurements.set(node.textContent, {
            width: node.width,
            height: node.height,
          });
        }
      },
    },
  );
  return measurements;
}

// The two bundled Latin subsets share these characters. Never fetch fallback
// glyphs. Substitute one dot per unsupported grapheme, including emoji sequences.
const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
function printable(value: string) {
  const normalized = value
    .slice(0, 1024)
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(segmenter.segment(normalized), ({ segment }) =>
    /^[ -~¡-¬®-ÿ–—‘’“”…]$/u.test(segment) ? segment : "·",
  ).join("");
}

const { typography, lockup, paddingX } = OG_CONFIG;
const titleStyle = {
  font: 0,
  lineHeight: typography.titleLineHeight,
  letterSpacing: typography.titleLetterSpacing,
};
const bodyStyle = { font: 1, lineHeight: 1.2, letterSpacing: "-0.015em" };
const ownerStyle = {
  font: 1,
  lineHeight: lockup.packageLineHeight,
  letterSpacing: lockup.packageLetterSpacing,
};

type Style = { font: number; lineHeight: number; letterSpacing: string };
type Line = { text: string; width: number; height: number };

async function measure(texts: string[], size: number, style: Style) {
  const metrics = await measureLines(
    [...new Set(texts)],
    fonts[style.font]!,
    size,
    style.lineHeight,
    style.letterSpacing,
  );
  return (text: string): Line => {
    const metric = metrics.get(text);
    if (!metric) throw new Error("Missing text measurement");
    return { text, ...metric };
  };
}

// Binary search actual advances using grapheme boundaries. Limit the measured
// prefix to bound path creation for large inputs. Even the narrowest supported
// glyph fills a line before 224 graphemes.
const danglingWord = /(?:^|\s)(?:&|a|an|and|at|by|for|in|of|on|or|the|to|with)$/i;

function splitGraphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), ({ segment }) => segment);
}

function cleanTruncatedEnd(text: string): string {
  return text.trimEnd().replace(/[,;:\-–—]+$/u, "").trimEnd();
}

async function wrap(
  value: string,
  width: number,
  size: number,
  style: Style,
  count: number,
): Promise<{ lines: Line[]; truncated: boolean }> {
  const lines: Line[] = [];
  let remaining = value;
  let truncated = false;
  while (remaining && lines.length < count) {
    const last = lines.length === count - 1;
    const graphemes = splitGraphemes(remaining);
    const prefix = graphemes.slice(0, 224).join("").trimEnd();
    const isEnd = prefix.length === remaining.length;
    const full = (await measure([prefix], size, style))(prefix);
    if (isEnd && full.width <= width) {
      lines.push(full);
      remaining = "";
      break;
    }
    const suffix = last ? "…" : "";
    let lo = 0,
      hi = prefix.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const rawCandidate = prefix.slice(0, mid);
      const candidate = (last ? cleanTruncatedEnd(rawCandidate) : rawCandidate.trimEnd()) + suffix;
      const line = (await measure([candidate], size, style))(candidate);
      if (line.width <= width) lo = mid;
      else hi = mid - 1;
    }
    let end = lo;
    const split = prefix.lastIndexOf(" ", lo);
    if (!last) {
      if (split >= lo * 0.55) {
        let chosen = split;
        const head = prefix.slice(0, split);
        if (danglingWord.test(head)) {
          const prev = head.trimEnd().lastIndexOf(" ");
          if (prev >= lo * 0.45) chosen = prev;
        }
        end = chosen;
      }
    } else if (split >= lo * 0.5) {
      // Snap final truncation to a word boundary whenever reasonable.
      end = split;
    }
    // Never cut inside a UTF-16 surrogate pair.
    if (end > 0 && end < prefix.length && /[\ud800-\udbff]/.test(prefix[end - 1]!)) {
      end--;
    }
    if (end === 0 && lo > 0) end = lo;
    if (end === 0) {
      // Single grapheme wider than the line; keep at least one to guarantee progress.
      end = splitGraphemes(prefix)[0]?.length ?? 1;
    }
    const piece = prefix.slice(0, end);
    const text = (last ? cleanTruncatedEnd(piece) : piece.trimEnd()) + suffix;
    lines.push((await measure([text], size, style))(text));
    remaining = remaining.slice(end).trimStart();
    if (last && remaining.length > 0) {
      truncated = true;
    } else if (last) {
      // If we snapped back to a word boundary and dropped characters, mark truncated.
      truncated = !isEnd || end < prefix.length;
    }
  }
  return { lines, truncated };
}

type DescriptionCandidate = { size: number; maxLines: number };
const OG_DESCRIPTION_CANDIDATES: readonly DescriptionCandidate[] = [
  { size: 32, maxLines: 2 }, // canonical default
  { size: 32, maxLines: 3 }, // canonical size, extra line
  { size: 28, maxLines: 2 }, // controlled step-down
  { size: 28, maxLines: 3 }, // controlled step-down + extra line
  { size: 24, maxLines: 3 }, // minimum readable floor
];
const BANNER_DESCRIPTION_CANDIDATES: readonly DescriptionCandidate[] = [
  { size: 24, maxLines: 1 }, // canonical default
  { size: 24, maxLines: 2 }, // canonical size, 2 lines
  { size: 22, maxLines: 2 }, // controlled step-down
  { size: 20, maxLines: 2 }, // minimum readable floor
];

async function fitDescription(
  value: string,
  width: number,
  compact: boolean,
  availableHeight: (descriptionHeight: number) => number,
  minTitleHeight: number,
): Promise<{ lines: Line[]; size: number; truncated: boolean }> {
  const candidates = compact ? BANNER_DESCRIPTION_CANDIDATES : OG_DESCRIPTION_CANDIDATES;
  const primary = candidates[0]!;
  if (!value) {
    return { lines: [], size: primary.size, truncated: false };
  }
  const primaryFit = await wrap(value, width, primary.size, bodyStyle, primary.maxLines);
  if (!primaryFit.truncated) {
    return { ...primaryFit, size: primary.size };
  }
  let best = {
    ...primaryFit,
    size: primary.size,
    kept: primaryFit.lines.reduce((n, l) => n + l.text.length, 0),
  };
  for (let i = 1; i < candidates.length; i++) {
    const candidate = candidates[i]!;
    const fit = await wrap(value, width, candidate.size, bodyStyle, candidate.maxLines);
    const height = fit.lines.reduce((h, l) => h + l.height, 0);
    if (availableHeight(height) < minTitleHeight) continue;
    if (!fit.truncated) {
      return { ...fit, size: candidate.size };
    }
    const kept = fit.lines.reduce((n, l) => n + l.text.length, 0);
    if (kept > best.kept) {
      best = { ...fit, size: candidate.size, kept };
    }
  }
  return { lines: best.lines, size: best.size, truncated: best.truncated };
}

// Score measured semantic breaks with the upstream 4:3 cost. For a single
// unbroken identifier, include a small window around the midpoint as fallback.
async function selectTitle(
  title: string,
  width: number,
  height: number,
  cap: number,
) {
  const midpoint = title.length / 2;
  const breaks = Array.from(title.matchAll(/[ ./_-]/g), (m) => m.index! + 1)
    .filter((i) => i < title.length)
    .sort((a, b) => Math.abs(a - midpoint) - Math.abs(b - midpoint))
    .slice(0, 8);
  const layouts = [
    [title],
    ...breaks.map((i) => [
      title.slice(0, i).trimEnd(),
      title.slice(i).trimStart(),
    ]),
  ];
  if (
    title.length > 12 &&
    !breaks.some((i) => Math.abs(i - midpoint) < title.length / 5)
  ) {
    for (const i of [Math.floor(midpoint), Math.ceil(midpoint)])
      layouts.push([title.slice(0, i), title.slice(i)]);
  }
  let best: { lines: Line[]; size: number; score: number } | undefined;
  const minimum = typography.titleCandidates.at(-1)!;
  // Keep candidate probes bounded even for adversarial combinations of separators.
  // A conservative two-line budget avoids measuring sixteen full strings per
  // tier when even the smallest title would need truncation.
  const probe =
    title.length > 35
      ? (await measure([title], minimum, titleStyle))(title)
      : null;
  if (!probe || probe.width <= width * 2.1) {
    for (const size of typography.titleCandidates) {
      if (size > cap) continue;
      if (best && size < best.score) break;
      const get = await measure(layouts.flat(), size, titleStyle);
      for (const layout of layouts) {
        const lines = layout.map(get);
        const widths = lines.map((l) => l.width);
        if (
          Math.max(...widths) > width ||
          lines.reduce((h, l) => h + l.height, 0) > height
        )
          continue;
        const balance = Math.min(...widths) / Math.max(...widths);
        const awkward =
          /(?:^|\s)(?:&|and|or|the|of|for|to|with)$/i.test(layout[0]!) ||
          /^[,.;:!?)]/.test(layout[1] ?? "");
        const score =
          lines.length === 1
            ? size
            : (size / typography.secondLineCost) *
              (0.85 + 0.15 * balance) *
              (awkward ? 0.9 : 1);
        if (!best || score > best.score) best = { lines, size, score };
      }
    }
  }
  if (best) return { ...best, truncated: false };
  const wrapped = await wrap(title, width, minimum, titleStyle, 2);
  return {
    size: minimum,
    lines: wrapped.lines,
    truncated: wrapped.truncated,
  };
}

function artwork(width: number, height: number) {
  const editorialWidth = Math.round(width * OG_CONFIG.editorialRatio);
  const artworkWidth = width - editorialWidth;
  // Resolve cumulative edges once so adjoining regions share a pixel boundary.
  const first = Math.round(height / OG_CONFIG.artworkRows);
  const second = Math.round((height * 2) / OG_CONFIG.artworkRows);
  const rowHeights = [first, second - first, height - second];
  const rowY = [0, first, second];
  const midLeftW = Math.round(artworkWidth * OG_CONFIG.middleNeutralSplit);
  const midRightW = artworkWidth - midLeftW;
  const botLeftW = Math.round(artworkWidth * OG_CONFIG.bottomPrimarySplit);
  const botRightW = artworkWidth - botLeftW;

  const exactIntegerGeometry =
    height % 3 === 0 &&
    artworkWidth % 10 === 0 &&
    (width * OG_CONFIG.editorialRatio) % 1 === 0;

  const makeRect = (
    id: string,
    role: ArtworkRectangle["role"],
    colorKey: ArtworkRectangle["colorKey"],
    x: number,
    y: number,
    w: number,
    h: number,
  ): ArtworkRectangle => ({
    id,
    role,
    colorKey,
    x: round(x, 2),
    y: round(y, 2),
    width: round(w, 2),
    height: round(h, 2),
    area: round(w * h, 2),
  });

  const rectangles: ArtworkRectangle[] = [
    makeRect(
      "navy",
      "primary",
      "lightPrimary",
      editorialWidth,
      rowY[0]!,
      artworkWidth,
      rowHeights[0]!,
    ),
    makeRect(
      "neutral-dark",
      "neutral",
      "darkBackground",
      editorialWidth,
      rowY[1]!,
      midLeftW,
      rowHeights[1]!,
    ),
    makeRect(
      "neutral-light",
      "neutral",
      "darkText",
      editorialWidth + midLeftW,
      rowY[1]!,
      midRightW,
      rowHeights[1]!,
    ),
    makeRect(
      "light-blue",
      "primary",
      "darkPrimary",
      editorialWidth,
      rowY[2]!,
      botLeftW,
      rowHeights[2]!,
    ),
    makeRect(
      "gold",
      "secondary",
      "secondary",
      editorialWidth + botLeftW,
      rowY[2]!,
      botRightW,
      rowHeights[2]!,
    ),
  ];

  const navyArea = rectangles[0]!.area;
  const neutralDarkArea = rectangles[1]!.area;
  const neutralLightArea = rectangles[2]!.area;
  const lightBlueArea = rectangles[3]!.area;
  const goldArea = rectangles[4]!.area;
  const primaryArea = round(navyArea + lightBlueArea, 2);
  const secondaryArea = goldArea;
  const chromaticArea = round(primaryArea + secondaryArea, 2);
  const neutralArea = round(neutralDarkArea + neutralLightArea, 2);

  const intendedRatios = {
    contentToGraphic: "5:3",
    graphicRows: "1:1:1",
    middleNeutral: "1:1",
    bottomChromatic: "3:2",
    chromaticDistribution: "5:3:2",
    primaryToSecondary: "4:1",
    chromaticToNeutral: "2:1",
  };

  return {
    exactIntegerGeometry,
    rectangles,
    areas: {
      chromatic: chromaticArea,
      neutral: neutralArea,
      primary: primaryArea,
      secondary: secondaryArea,
      navy: navyArea,
      lightBlue: lightBlueArea,
      gold: goldArea,
      neutralDark: neutralDarkArea,
      neutralLight: neutralLightArea,
    },
    intendedRatios,
    resolvedRatios: {
      contentToGraphic: round(editorialWidth / artworkWidth, 4),
      primaryShare: round(primaryArea / chromaticArea, 4),
      secondaryShare: round(secondaryArea / chromaticArea, 4),
      navyShare: round(navyArea / chromaticArea, 4),
      lightBlueShare: round(lightBlueArea / chromaticArea, 4),
      chromaticToNeutral: round(chromaticArea / neutralArea, 4),
      neutralDarkToLight: round(neutralDarkArea / neutralLightArea, 4),
    },
  };
}

const LOCKUP_CANDIDATES = [lockup.packageFontSize, 36, 32, 28, 24] as const;

async function fitLockup(
  value: string,
  width: number,
): Promise<{ lines: Line[]; size: number; truncated: boolean }> {
  if (!value) {
    return { lines: [], size: lockup.packageFontSize, truncated: false };
  }
  for (const size of LOCKUP_CANDIDATES) {
    const result = await wrap(value, width, size, ownerStyle, 1);
    if (!result.truncated) {
      return { ...result, size };
    }
  }
  const minSize = LOCKUP_CANDIDATES.at(-1)!;
  const fallback = await wrap(value, width, minSize, ownerStyle, 1);
  return { ...fallback, size: minSize };
}

export async function render(input: RenderInput): Promise<Uint8Array<ArrayBuffer>> {
  const { format, scale } = input;
  if (!(scale >= 0.1 && scale <= 3) || !Object.hasOwn(formats, format))
    throw new RangeError("Invalid canvas");
  const design = formats[format];
  const paddingY = format === "banner" ? 48 : 64;
  const width = Math.round(design.width * scale);
  const height = Math.round(design.height * scale);
  const editorialWidth = Math.round(width * OG_CONFIG.editorialRatio);
  const artworkWidth = width - editorialWidth;
  const maxContentWidth =
    Math.round(design.width * OG_CONFIG.editorialRatio) - 2 * paddingX;
  const limit = maxContentWidth - typography.opticalClearance;
  if (!fonts) throw new Error("Renderer is not initialized");
  const bg = tokens.color.hex.dark.base.background;
  const fg = tokens.color.hex.dark.base.text;
  const muted = tokens.color.hex.dark.text["300"];
  const pBase = tokens.color.hex.light.base.primary;
  const pDark = tokens.color.hex.dark.base.primary;
  const gold = tokens.color.hex.dark.base.secondary;
  const compact = format === "banner";
  const websiteSize = compact ? 20 : 24;
  // Lockup displays the technical repository name without an @owner prefix.
  // Legacy callers passing only `owner` (without `lockup`) fall back to owner.
  const lockupSource = input.lockup !== undefined ? input.lockup : input.owner;
  const lockupLabel = printable(lockupSource);
  const [identityResult, websiteResult] = await Promise.all([
    fitLockup(lockupLabel, limit - lockup.logoWidth - lockup.gap),
    wrap(printable(input.url), limit, websiteSize, bodyStyle, 1),
  ]);
  const identity = identityResult.lines;
  const lockupFontSize = identityResult.size;
  const website = websiteResult.lines;
  const pkgMetric = identity[0];
  const headerHeight = Math.max(lockup.logoHeight, pkgMetric?.height ?? 0);
  const logoY = paddingY + (headerHeight - lockup.logoHeight) / 2;
  const ownerX = paddingX + lockup.logoWidth + lockup.gap;
  const pkgY = paddingY + (headerHeight - (pkgMetric?.height ?? 0)) / 2;
  const stackHeight = (lines: Line[]) =>
    lines.reduce((h, l) => h + l.height, 0);
  const gap = compact ? 8 : 16;
  const websiteY = design.height - paddingY - stackHeight(website);
  const titleTopMin =
    paddingY + headerHeight + typography.minHeaderGap + typography.opticalClearance;
  const minTitleHeight = Math.ceil(
    typography.titleCandidates.at(-1)! * typography.titleLineHeight,
  );
  const descriptionFit = await fitDescription(
    printable(input.description),
    limit,
    compact,
    (descHeight) =>
      websiteY - (website.length ? gap : 0) - descHeight - (descHeight ? gap : 0) - titleTopMin,
    minTitleHeight,
  );
  const description = descriptionFit.lines;
  const descriptionSize = descriptionFit.size;
  const descriptionY =
    websiteY - (website.length ? gap : 0) - stackHeight(description);
  const titleBottomY = descriptionY - (description.length ? gap : 0);
  const titleLayout = await selectTitle(
    printable(input.title) || "Repository",
    limit,
    titleBottomY - titleTopMin,
    compact ? 80 : 96,
  );
  const titleSize = titleLayout.size;
  const titleBlockHeight = stackHeight(titleLayout.lines);
  const titleY = titleBottomY - titleBlockHeight;
  const lineWidthsRounded = titleLayout.lines.map((l) => l.width);
  const maxLineWidth = Math.max(...lineWidthsRounded);

  function typeset(
    lines: Line[],
    top: number,
    fontSize: number,
    style: Style,
    color: string,
    left: number = paddingX,
  ) {
    const font = fonts[style.font]!;
    return lines.map((line) => {
      const y = top;
      top += line.height;
      return {
        type: "div",
        props: {
          children: line.text,
          style: {
            position: "absolute",
            left,
            top: y,
            display: "flex",
            whiteSpace: "nowrap",
            color,
            fontFamily: font.name,
            fontWeight: font.weight,
            fontSize,
            lineHeight: style.lineHeight,
            letterSpacing: style.letterSpacing,
          },
        },
      };
    });
  }
  const tree = {
    type: "div",
    props: {
      style: {
        display: "flex",
        width: design.width,
        height: design.height,
        backgroundColor: bg,
      },
      children: [
        {
          type: "img",
          props: {
            src: loadLogoDataUri(pDark),
            width: lockup.logoWidth,
            height: lockup.logoHeight,
            style: { position: "absolute", left: paddingX, top: logoY },
          },
        },
        ...typeset(
          identity,
          pkgY,
          lockupFontSize,
          ownerStyle,
          fg,
          ownerX,
        ),
        ...typeset(titleLayout.lines, titleY, titleSize, titleStyle, fg),
        ...typeset(description, descriptionY, descriptionSize, bodyStyle, fg),
        ...typeset(website, websiteY, websiteSize, bodyStyle, muted),
      ],
    },
  };
  const svg = await satori(tree as Parameters<typeof satori>[0], {
    width: design.width,
    height: design.height,
    fonts,
  });
  const graphic = artwork(width, height);
  const divisor = gcd(width, height);
  const colors = {
    lightPrimary: {
      oklch: tokens.color.light.base.primary,
      hex: pBase,
      rgb: hexToRgbTuple(pBase),
    },
    darkPrimary: {
      oklch: tokens.color.dark.base.primary,
      hex: pDark,
      rgb: hexToRgbTuple(pDark),
    },
    secondary: {
      oklch: tokens.color.dark.base.secondary,
      hex: gold,
      rgb: hexToRgbTuple(gold),
    },
    darkBackground: {
      oklch: tokens.color.dark.base.background,
      hex: bg,
      rgb: hexToRgbTuple(bg),
    },
    darkText: {
      oklch: tokens.color.dark.base.text,
      hex: fg,
      rgb: hexToRgbTuple(fg),
    },
  };
  // Draw the same integer rectangles reported in the PNG, after scaling the editorial
  // paths. This avoids translucent seams at fractional and non-divisible row heights.
  const blocks = graphic.rectangles
    .map(
      (r) =>
        `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" fill="${colors[r.colorKey].hex}"/>`,
    )
    .join("");
  const paths = svg.slice(svg.indexOf(">") + 1, svg.lastIndexOf("</svg>"));
  const composite = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}"><g transform="scale(${width / design.width} ${height / design.height})">${paths}</g>${blocks}</svg>`;
  const rasterizer = new Resvg(composite, { font: { loadSystemFonts: false } });
  let rawPng: Uint8Array;
  try {
    const image = rasterizer.render();
    try { rawPng = image.asPng(); }
    finally { image.free(); }
  } finally { rasterizer.free(); }

  function support(lines: Line[], y: number, size: number, truncated: boolean) {
    return lines.length
      ? {
          lines: lines.map((l) => l.text),
          lineWidths: lines.map((l) => l.width),
          x: paddingX,
          y,
          size,
          blockHeight: stackHeight(lines),
          truncated,
        }
      : null;
  }
  const constructionSpec = {
    package: "@amansanoj/brand",
    scale,
    designCanvas: [design.width, design.height],
    designUnits: ["safeArea", "lockup", "text", "spacingScale", "typography"],
    format,
    canvas: [width, height],
    aspectRatio: `${width / divisor}:${height / divisor}`,
    coordinateSystem: {
      origin: "top-left",
      units: "px",
      xAxis: "right",
      yAxis: "down",
    },
    regions: {
      content: {
        x: 0,
        y: 0,
        width: editorialWidth,
        height,
        area: editorialWidth * height,
      },
      graphic: {
        x: editorialWidth,
        y: 0,
        width: artworkWidth,
        height,
        area: artworkWidth * height,
      },
    },
    safeArea: {
      x: OG_CONFIG.paddingX,
      y: paddingY,
      width: maxContentWidth,
      height: design.height - 2 * paddingY,
      area: maxContentWidth * (design.height - 2 * paddingY),
      paddingX: OG_CONFIG.paddingX,
      paddingY,
      opticalClearance: OG_CONFIG.typography.opticalClearance,
    },
    artwork: graphic,
    lockup: {
      logo: {
        x: OG_CONFIG.paddingX,
        y: logoY,
        width: OG_CONFIG.lockup.logoWidth,
        height: round(lockup.logoHeight, 4),
        nativeViewBox: [300, 167],
        nativeAspectRatio: "300:167",
        aspectDeltaPct: 0,
      },
      packageName: pkgMetric
        ? {
            text: pkgMetric.text,
            x:
              OG_CONFIG.paddingX +
              OG_CONFIG.lockup.logoWidth +
              OG_CONFIG.lockup.gap,
            y: pkgY,
            width: round(pkgMetric.width, 2),
            height: round(pkgMetric.height, 2),
            fontSize: lockupFontSize,
            lineHeight: OG_CONFIG.lockup.packageLineHeight,
            gapFromLogo: OG_CONFIG.lockup.gap,
            truncated: identityResult.truncated,
          }
        : null,
    },
    text: {
      description: support(description, descriptionY, descriptionSize, descriptionFit.truncated),
      url: support(website, websiteY, websiteSize, websiteResult.truncated),
      title: {
        lines: titleLayout.lines.map((l) => l.text),
        lineCount: titleLayout.lines.length,
        lineWidths: lineWidthsRounded,
        availableWidth: maxContentWidth,
        maxLineWidth,
        widthUtilizationPct: round((maxLineWidth / maxContentWidth) * 100, 2),
        size: titleSize,
        fontWeight: OG_CONFIG.typography.titleFontWeight,
        lineHeight: OG_CONFIG.typography.titleLineHeight,
        letterSpacing: OG_CONFIG.typography.titleLetterSpacing,
        blockHeight: titleBlockHeight,
        x: OG_CONFIG.paddingX,
        y: titleY,
        bottomAnchorY: titleBottomY,
        secondLineCost: "4:3",
        truncated: titleLayout.truncated,
      },
    },
    principles: {
      contentToGraphic: "Fibonacci 5:3 rational approximation of phi",
      spacing: "8 * [1, 2, 3, 5, 8, 13, 21, 34]",
      chromaticDistribution:
        "Pareto 80:20 primary:secondary (5:3:2 navy:lightBlue:gold)",
      secondLineCost: "Perfect fourth (4:3)",
      monogram: "Native 300:167 AS viewBox",
      geometry: graphic.exactIntegerGeometry
        ? "Exact integer pixel boundaries"
        : "Rational proportions; row heights rounded during rasterization",
    },
    spacingScale: OG_CONFIG.spacingScale,
    typography: {
      display: "Instrument Sans 600",
      ui: "Geist 500",
      packageSize: lockupFontSize,
      descriptionSize,
      websiteSize,
      titleSize,
      titleLineCount: titleLayout.lines.length,
      titleLineWidths: lineWidthsRounded,
      titleCandidates: OG_CONFIG.typography.titleCandidates,
      secondLineCost: "4:3",
      logoSize: [OG_CONFIG.lockup.logoWidth, round(lockup.logoHeight, 4)],
    },
    colors,
    colorsOklch: {
      lightPrimary: colors.lightPrimary.oklch,
      darkPrimary: colors.darkPrimary.oklch,
      secondary: colors.secondary.oklch,
      darkBackground: colors.darkBackground.oklch,
      darkText: colors.darkText.oklch,
    },
  };
  // tEXt is Latin-1. JSON Unicode escapes preserve every code unit for readers
  // irrespective of their default text encoding.
  return embedConstructionMetadata(rawPng, {
    Software: "Repo OG Generator",
    Description: JSON.stringify(constructionSpec).replace(
      /[^ -~]/g,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    ),
  });
}
