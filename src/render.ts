// Adapted from amansanoj/brand docs/src/lib/og.ts at 5d297ccf275963936a8b8fe20b2a531c6a75c94a.
// Upstream owns publication proportions, line scoring, fonts and construction metadata.
// Repository fields, overflow decisions and scaled integer pixel geometry live here.
import satori, {init} from "satori/standalone";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import tokens from "@amansanoj/brand/tokens" with { type: "json" };
import {
  formats,
  iconSizes,
  iconThemes,
  slugifyIconName,
  type AppIconOutput,
  type AppIconSize,
  type AppIconTheme,
  type AppIconVariant,
  type PublicationFormat,
} from "./schema.js";
import {
  APP_ICON_CONFIG,
  OG_CONFIG,
  computeArtwork,
  formatPaddingY,
  getAppIconColors,
  round,
} from "./geometry.js";
import { buildZip, type ZipEntry } from "./zip.js";
export { OG_CONFIG, APP_ICON_CONFIG, type RectSpec, type ArtworkRectangle } from "./geometry.js";


export interface RenderInput {
  format: PublicationFormat;
  title: string;
  description: string;
  url: string;
  scale: number;
}

export interface AppIconInput {
  format: "icon";
  title: string;
  theme: AppIconTheme;
  variant: AppIconVariant;
  output: AppIconOutput;
  size: AppIconSize;
}

export type AnyRenderInput = RenderInput | AppIconInput;

export interface AppIconLayoutSpec {
  package: "@amansanoj/brand";
  grid: "editorial-signature-1-2-2";
  title: string;
  theme: AppIconTheme;
  variant: AppIconVariant;
  output: AppIconOutput;
  canvas: readonly [number, number];
  masterCanvas: readonly [number, number];
  layoutBox: {
    inset: number;
    x: number;
    y: number;
    width: number;
    height: number;
  };
  maskableTransform: {
    scale: number;
    offsetX: number;
    offsetY: number;
    safeCircleRadius: number;
  } | null;
  colors: {
    background: string;
    monogram: string;
    title: string;
  };
  monogram: {
    x: number;
    y: number;
    width: number;
    height: number;
    nativeViewBox: readonly [number, number];
  };
  text: {
    fontFamily: string;
    fontWeight: number;
    lineHeight: number;
    letterSpacing: string;
    size: number;
    usedFallbackTier: boolean;
    lines: readonly string[];
    lineWidths: readonly number[];
    x: number;
    line1Top: number;
    line2Top: number;
    bottomAnchorY: number;
  };
}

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
  }).catch(error => {
    ready = undefined;
    throw error;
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

const PNG_MAGIC = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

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
  const { editorialWidth: _e, artworkWidth: _a, rowHeights: _r, ...spec } = computeArtwork(width, height);
  return spec;
}

export async function render(input: RenderInput): Promise<Uint8Array<ArrayBuffer>> {
  const { format, scale } = input;
  if (!(scale >= 0.1 && scale <= 3) || !Object.hasOwn(formats, format))
    throw new RangeError("Invalid canvas");
  const design = formats[format];
  const paddingY = formatPaddingY(format);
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
  // Display website without protocol prefix (and strip trailing slash on bare origins).
  const displayUrl = printable(input.url)
    .replace(/^https?:\/\//i, "")
    .replace(/^([^/]+)\/$/, "$1");
  const websiteResult = await wrap(displayUrl, limit, websiteSize, bodyStyle, 1);
  const website = websiteResult.lines;
  const headerHeight = lockup.logoHeight;
  const logoY = paddingY;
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
    Software: "Asset Studio",
    Description: JSON.stringify(constructionSpec).replace(
      /[^ -~]/g,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    ),
  });
}

let cachedLogoPaths: string[] | null = null;
function getLogoPaths(): string[] {
  if (cachedLogoPaths) return cachedLogoPaths;
  if (!logo) throw new Error("Renderer is not initialized");
  const paths = Array.from(logo.matchAll(/\sd="([^"]+)"/g), (m) => m[1]!);
  if (paths.length === 0) throw new Error("No path geometry found in canonical logo SVG");
  cachedLogoPaths = paths;
  return paths;
}

async function resolveAppIconTitleLayout(title: string) {
  if (!fonts) throw new Error("Renderer is not initialized");
  const { sharedFontSize, fallbackSizes, lineHeight, letterSpacing, opticalClearance } =
    APP_ICON_CONFIG.typography;
  const maxWidth = APP_ICON_CONFIG.contentWidth - opticalClearance;
  const bottomAnchorY = APP_ICON_CONFIG.masterSize - APP_ICON_CONFIG.padding; // 920
  const normalized = printable(title).slice(0, 64).trim();
  if (!normalized) throw new Error(`Invalid app icon title: "${title}"`);

  const words = normalized.split(" ");
  const twoLineCandidates: string[][] = [];
  for (let i = 1; i < words.length; i++) {
    twoLineCandidates.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
  }
  const allTexts = [...new Set([normalized, ...twoLineCandidates.flat()])];
  const orphanPattern = /(?:^|\s)(?:&|a|an|and|at|by|for|in|of|on|or|the|to|with)$/i;

  for (const size of [sharedFontSize, ...fallbackSizes]) {
    const measured = await measureLines(allTexts, fonts[0]!, size, lineHeight, letterSpacing);
    const lineBoxHeight = size * lineHeight;
    const line2Top = bottomAnchorY - lineBoxHeight;
    const line1Top = line2Top - lineBoxHeight;

    const single = measured.get(normalized);
    if (single && single.width <= maxWidth) {
      return {
        normalized,
        size,
        usedFallbackTier: size !== sharedFontSize,
        lines: [normalized] as readonly string[],
        widths: [single.width] as readonly number[],
        line1Top,
        line2Top,
        bottomAnchorY,
      };
    }

    let bestTwo: { lines: string[]; widths: number[]; score: number } | undefined;
    for (const pair of twoLineCandidates) {
      const m0 = measured.get(pair[0]!);
      const m1 = measured.get(pair[1]!);
      if (!m0 || !m1) continue;
      if (m0.width > maxWidth || m1.width > maxWidth) continue;
      const balance = Math.min(m0.width, m1.width) / Math.max(m0.width, m1.width);
      const orphanPenalty = orphanPattern.test(pair[0]!) ? 0.85 : 1;
      const score = balance * orphanPenalty;
      if (!bestTwo || score > bestTwo.score) {
        bestTwo = { lines: pair, widths: [m0.width, m1.width], score };
      }
    }
    if (bestTwo) {
      return {
        normalized,
        size,
        usedFallbackTier: size !== sharedFontSize,
        lines: bestTwo.lines,
        widths: bestTwo.widths,
        line1Top,
        line2Top,
        bottomAnchorY,
      };
    }
  }

  throw new Error(`App icon title cannot fit safely within 2 lines: "${title}"`);
}

function rasterizeIconSvg(svg: string, size: number): Uint8Array {
  const rasterizer = new Resvg(svg, {
    fitTo: { mode: "width", value: size },
    font: { loadSystemFonts: false },
  });
  try {
    const image = rasterizer.render();
    try { return image.asPng(); }
    finally { image.free(); }
  } finally { rasterizer.free(); }
}

function encodeMetadataDescription(spec: unknown): string {
  return JSON.stringify(spec).replace(
    /[^ -~]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
}

/**
 * Generates the canonical Brand Editorial Signature Grid (1:2:2) application icon
 * SVG master and layout specification using the shared Satori/Resvg WASM runtime.
 */
export async function computeAppIcon(
  input: Omit<AppIconInput, "format">,
): Promise<{ svg: string; spec: AppIconLayoutSpec }> {
  if (!fonts) throw new Error("Renderer is not initialized");
  const M = APP_ICON_CONFIG.masterSize;
  const pad = APP_ICON_CONFIG.padding;
  const monoW = APP_ICON_CONFIG.monogram.width;
  const monoH = APP_ICON_CONFIG.monogram.height;
  const colors = getAppIconColors(input.theme);
  const logoPaths = getLogoPaths();
  const logoPathScale = monoW / APP_ICON_CONFIG.monogram.nativeWidth;

  const layout = await resolveAppIconTitleLayout(input.title);
  const textChildren = layout.lines.map((line, i) => {
    const top = layout.lines.length === 1 ? layout.line2Top : i === 0 ? layout.line1Top : layout.line2Top;
    return {
      type: "div",
      props: {
        children: line,
        style: {
          position: "absolute",
          left: pad,
          top,
          display: "flex",
          whiteSpace: "nowrap",
          color: colors.title,
          fontFamily: APP_ICON_CONFIG.typography.fontFamily,
          fontWeight: APP_ICON_CONFIG.typography.fontWeight,
          fontSize: layout.size,
          lineHeight: APP_ICON_CONFIG.typography.lineHeight,
          letterSpacing: APP_ICON_CONFIG.typography.letterSpacing,
        },
      },
    };
  });

  const textSvg = await satori(
    {
      type: "div",
      props: {
        style: { display: "flex", width: M, height: M, backgroundColor: "transparent" },
        children: textChildren,
      },
    } as Parameters<typeof satori>[0],
    {
      width: M,
      height: M,
      fonts: [fonts[0]!],
    },
  );

  const glyphPaths = textSvg.slice(textSvg.indexOf(">") + 1, textSvg.lastIndexOf("</svg>"));
  const monogramGroup =
    `<g transform="translate(${pad} ${pad}) scale(${logoPathScale.toFixed(6)})">` +
    logoPaths.map((d) => `<path d="${d}" fill="${colors.monogram}"/>`).join("") +
    `</g>`;
  const inner = monogramGroup + glyphPaths;

  const isMaskable = input.variant === "maskable";
  const { scale, offsetX, offsetY, safeCircleRatio } = APP_ICON_CONFIG.maskable;
  const content = isMaskable
    ? `<g transform="translate(${M / 2 + offsetX} ${M / 2 + offsetY}) scale(${scale}) translate(${-M / 2} ${-M / 2})">${inner}</g>`
    : inner;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${M}" height="${M}" viewBox="0 0 ${M} ${M}" fill="none">` +
    `<rect width="${M}" height="${M}" fill="${colors.background}"/>` +
    content +
    `</svg>`;

  const outputSize = input.output === "svg" ? M : input.size;
  const spec: AppIconLayoutSpec = {
    package: "@amansanoj/brand",
    grid: "editorial-signature-1-2-2",
    title: layout.normalized,
    theme: input.theme,
    variant: input.variant,
    output: input.output,
    canvas: [outputSize, outputSize],
    masterCanvas: [M, M],
    layoutBox: {
      inset: pad,
      x: pad,
      y: pad,
      width: APP_ICON_CONFIG.contentWidth,
      height: APP_ICON_CONFIG.contentWidth,
    },
    maskableTransform: isMaskable
      ? { scale, offsetX, offsetY, safeCircleRadius: M * safeCircleRatio }
      : null,
    colors,
    monogram: {
      x: pad,
      y: pad,
      width: monoW,
      height: round(monoH, 4),
      nativeViewBox: [APP_ICON_CONFIG.monogram.nativeWidth, APP_ICON_CONFIG.monogram.nativeHeight],
    },
    text: {
      fontFamily: APP_ICON_CONFIG.typography.fontFamily,
      fontWeight: APP_ICON_CONFIG.typography.fontWeight,
      lineHeight: APP_ICON_CONFIG.typography.lineHeight,
      letterSpacing: APP_ICON_CONFIG.typography.letterSpacing,
      size: layout.size,
      usedFallbackTier: layout.usedFallbackTier,
      lines: layout.lines,
      lineWidths: layout.widths.map((w) => round(w, 2)),
      x: pad,
      line1Top: round(layout.line1Top, 2),
      line2Top: round(layout.line2Top, 2),
      bottomAnchorY: layout.bottomAnchorY,
    },
  };

  return { svg, spec };
}

export async function renderAppIcon(
  input: Omit<AppIconInput, "format">,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; contentType: string; spec: AppIconLayoutSpec; svg: string }> {
  const { svg, spec } = await computeAppIcon(input);
  if (input.output === "svg") {
    return {
      bytes: new TextEncoder().encode(svg) as Uint8Array<ArrayBuffer>,
      contentType: "image/svg+xml; charset=utf-8",
      spec,
      svg,
    };
  }
  const rawPng = rasterizeIconSvg(svg, input.size);
  const bytes = embedConstructionMetadata(rawPng, {
    Software: "Asset Studio",
    Description: encodeMetadataDescription(spec),
  }) as Uint8Array<ArrayBuffer>;
  return { bytes, contentType: "image/png", spec, svg };
}

export async function renderAppIconBundle(title: string): Promise<{ zip: Uint8Array<ArrayBuffer>; slug: string }> {
  const slug = slugifyIconName(title);
  const entries: ZipEntry[] = [];
  const encoder = new TextEncoder();

  for (const theme of iconThemes) {
    const standard = await computeAppIcon({ title, theme, variant: "standard", output: "svg", size: 1024 });
    entries.push({ name: `${slug}-${theme}.svg`, data: encoder.encode(standard.svg) });
    for (const size of iconSizes) {
      const rawPng = rasterizeIconSvg(standard.svg, size);
      const spec = { ...standard.spec, output: "png" as const, canvas: [size, size] as const };
      entries.push({
        name: `${slug}-${theme}-${size}.png`,
        data: embedConstructionMetadata(rawPng, {
          Software: "Asset Studio",
          Description: encodeMetadataDescription(spec),
        }),
      });
    }
    const maskable = await computeAppIcon({ title, theme, variant: "maskable", output: "png", size: 512 });
    const rawMaskPng = rasterizeIconSvg(maskable.svg, 512);
    entries.push({
      name: `${slug}-${theme}-maskable-512.png`,
      data: embedConstructionMetadata(rawMaskPng, {
        Software: "Asset Studio",
        Description: encodeMetadataDescription(maskable.spec),
      }),
    });
  }

  const dark = getAppIconColors("dark");
  const manifest = {
    name: title.trim().replace(/\s+/g, " "),
    short_name: title.trim().replace(/\s+/g, " "),
    start_url: "/",
    scope: "/",
    display: "browser",
    background_color: dark.background,
    theme_color: dark.background,
    icons: [
      { src: `/icons/${slug}-dark-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `/icons/${slug}-dark-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `/icons/${slug}-dark-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  entries.push({
    name: "manifest.webmanifest",
    data: encoder.encode(JSON.stringify(manifest, null, 2) + "\n"),
  });

  return { zip: buildZip(entries), slug };
}
