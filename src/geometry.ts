import { formats } from "./schema.js";

/**
 * Shared mathematical constants and artwork subdivision geometry for OG Studio
 * publication covers. Imported by both the WASM renderer and the documentation
 * construction specimen so measurements never drift.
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

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function computeArtwork(width: number, height: number) {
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
    makeRect("navy", "primary", "lightPrimary", editorialWidth, rowY[0]!, artworkWidth, rowHeights[0]!),
    makeRect("neutral-dark", "neutral", "darkBackground", editorialWidth, rowY[1]!, midLeftW, rowHeights[1]!),
    makeRect("neutral-light", "neutral", "darkText", editorialWidth + midLeftW, rowY[1]!, midRightW, rowHeights[1]!),
    makeRect("light-blue", "primary", "darkPrimary", editorialWidth, rowY[2]!, botLeftW, rowHeights[2]!),
    makeRect("gold", "secondary", "secondary", editorialWidth + botLeftW, rowY[2]!, botRightW, rowHeights[2]!),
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

  return {
    exactIntegerGeometry,
    rectangles,
    editorialWidth,
    artworkWidth,
    rowHeights,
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
    intendedRatios: {
      contentToGraphic: "5:3",
      graphicRows: "1:1:1",
      middleNeutral: "1:1",
      bottomChromatic: "3:2",
      chromaticDistribution: "5:3:2",
      primaryToSecondary: "4:1",
      chromaticToNeutral: "2:1",
    },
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

export function formatPaddingY(format: keyof typeof formats): number {
  return format === "banner" ? 48 : 64;
}
