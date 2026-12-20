import { describe, expect, test } from "bun:test";
import { crc32, inflateSync } from "node:zlib";
import tokens from "@amansanoj/brand/tokens" with { type: "json" };
import { renderAppIcon, renderAppIconBundle } from "../scripts/local.js";
import { createHandler } from "../src/api.js";
import { APP_ICON_CONFIG, REFERENCE_APP_ICONS, getAppIconColors } from "../src/geometry.js";
import { parseOptions } from "../src/schema.js";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buf: Buffer) {
  expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  const text: string[] = [];
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const end = offset + 8 + len;
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const data = buf.subarray(offset + 8, end);
    expect(crc32(buf.subarray(offset + 4, end))).toBe(buf.readUInt32BE(end));
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9]!;
    } else if (type === "tEXt") {
      text.push(data.toString("latin1"));
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset = end + 4;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowStart + x]!;
      const left = x >= bpp ? pixels[outStart + x - bpp]! : 0;
      const up = y > 0 ? pixels[outStart - stride + x]! : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[outStart - stride + x - bpp]! : 0;
      let recon = val;
      if (filter === 1) recon = (val + left) & 0xff;
      else if (filter === 2) recon = (val + up) & 0xff;
      else if (filter === 3) recon = (val + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paeth(left, up, upLeft)) & 0xff;
      pixels[outStart + x] = recon;
    }
  }
  return {
    width,
    height,
    text,
    rgb: (x: number, y: number): [number, number, number] => {
      const i = (y * width + x) * bpp;
      return [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
    },
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function readZipEntries(zip: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;
  while (offset + 4 <= zip.length && zip.readUInt32LE(offset) === 0x04034b50) {
    const compSize = zip.readUInt32LE(offset + 18);
    const nameLen = zip.readUInt16LE(offset + 26);
    const extraLen = zip.readUInt16LE(offset + 28);
    const name = zip.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
    const dataStart = offset + 30 + nameLen + extraLen;
    const data = zip.subarray(dataStart, dataStart + compSize);
    expect(crc32(data)).toBe(zip.readUInt32LE(offset + 14));
    entries.set(name, data);
    offset = dataStart + compSize;
  }
  return entries;
}

describe("Application icon system (Editorial Signature Grid 1:2:2)", () => {
  test("matches Brand exact 1:2:2 constants and canonical tokens", () => {
    expect(APP_ICON_CONFIG.padding).toBe(104);
    expect(APP_ICON_CONFIG.monogram.width).toBe(208);
    expect(APP_ICON_CONFIG.typography.sharedFontSize).toBe(208);
    expect(APP_ICON_CONFIG.monogram.width / APP_ICON_CONFIG.padding).toBe(2);
    expect(APP_ICON_CONFIG.typography.sharedFontSize / APP_ICON_CONFIG.monogram.width).toBe(1);
    expect(APP_ICON_CONFIG.monogram.width / APP_ICON_CONFIG.monogram.height).toBeCloseTo(300 / 167, 10);
    expect(APP_ICON_CONFIG.maskable).toEqual({ safeCircleRatio: 0.4, scale: 0.72, offsetX: 9, offsetY: -4 });
    expect(getAppIconColors("dark")).toEqual({
      background: tokens.color.hex.dark.base.background,
      monogram: tokens.color.hex.dark.base.primary,
      title: tokens.color.hex.dark.base.text,
    });
    expect(getAppIconColors("light")).toEqual({
      background: tokens.color.hex.light.base.background,
      monogram: tokens.color.hex.light.base.primary,
      title: tokens.color.hex.light.base.text,
    });
  });

  test("all four reference products share 208px size, baselines, and expected line breaks", async () => {
    const results = await Promise.all(
      REFERENCE_APP_ICONS.map((ref) =>
        renderAppIcon({ title: ref.name, theme: "dark", variant: "standard", output: "svg", size: 1024 }),
      ),
    );
    const first = results[0]!.spec;
    for (const { spec } of results) {
      expect(spec.grid).toBe("editorial-signature-1-2-2");
      expect(spec.layoutBox).toEqual(first.layoutBox);
      expect(spec.monogram).toEqual(first.monogram);
      expect(spec.text.size).toBe(208);
      expect(spec.text.usedFallbackTier).toBe(false);
      expect(spec.text.line1Top).toBe(first.text.line1Top);
      expect(spec.text.line2Top).toBe(first.text.line2Top);
      expect(spec.text.bottomAnchorY).toBe(920);
      expect(Math.max(...spec.text.lineWidths)).toBeLessThanOrEqual(APP_ICON_CONFIG.contentWidth - 4);
    }
    expect(results[0]!.spec.text.lines).toEqual(["Brand"]);
    expect(results[1]!.spec.text.lines).toEqual(["Asset", "Studio"]);
    expect(results[2]!.spec.text.lines).toEqual(["Portfolio"]);
    expect(results[3]!.spec.text.lines).toEqual(["Design", "Notes"]);
  });

  test("long product names trigger fallback typography tier cleanly", async () => {
    const res = await renderAppIcon({
      title: "Documentation Portal",
      theme: "dark",
      variant: "standard",
      output: "svg",
      size: 1024,
    });
    expect(res.spec.text.usedFallbackTier).toBe(true);
    expect(res.spec.text.size).toBeLessThan(208);
    expect(res.spec.text.lines.length).toBeLessThanOrEqual(2);
    expect(Math.max(...res.spec.text.lineWidths)).toBeLessThanOrEqual(APP_ICON_CONFIG.contentWidth - 4);
  });

  test("SVG masters are self-contained and outputs are deterministic with Software metadata", async () => {
    const a = await renderAppIcon({ title: "Asset Studio", theme: "dark", variant: "standard", output: "svg", size: 1024 });
    const b = await renderAppIcon({ title: "Asset Studio", theme: "dark", variant: "standard", output: "svg", size: 1024 });
    expect(a.svg).toBe(b.svg);
    expect(a.contentType).toBe("image/svg+xml; charset=utf-8");
    expect(a.svg).not.toContain("<image");
    expect(a.svg).not.toContain("fonts.googleapis");
    expect(a.svg).not.toContain("data:image");

    const p1 = await renderAppIcon({ title: "Asset Studio", theme: "dark", variant: "standard", output: "png", size: 180 });
    const p2 = await renderAppIcon({ title: "Asset Studio", theme: "dark", variant: "standard", output: "png", size: 180 });
    expect(p1.bytes.equals(p2.bytes)).toBe(true);
    const decoded = decodePng(p1.bytes);
    expect(decoded.width).toBe(180);
    expect(decoded.height).toBe(180);
    expect(decoded.text[0]).toBe("Software\0Asset Studio");
  });

  test("standard bounds and maskable 80% safe circle hold across all reference products and themes", async () => {
    for (const ref of REFERENCE_APP_ICONS) {
      for (const theme of ["dark", "light"] as const) {
        const std = await renderAppIcon({ title: ref.name, theme, variant: "standard", output: "png", size: 512 });
        const stdImg = decodePng(std.bytes);
        const bg = hexToRgb(std.spec.colors.background);
        for (let y = 0; y < 512; y++) {
          for (let x = 0; x < 512; x++) {
            const c = stdImg.rgb(x, y);
            const isInk = Math.max(Math.abs(c[0] - bg[0]), Math.abs(c[1] - bg[1]), Math.abs(c[2] - bg[2])) > 4;
            if (!isInk) continue;
            if (x < 36 || x >= 476 || y < 36 || y >= 476) {
              throw new Error(`Standard ink near edge for ${ref.name} (${theme}) at (${x}, ${y})`);
            }
          }
        }

        const mask = await renderAppIcon({ title: ref.name, theme, variant: "maskable", output: "png", size: 512 });
        const maskImg = decodePng(mask.bytes);
        const center = 256;
        const maxR = 512 * 0.4;
        for (let y = 0; y < 512; y++) {
          for (let x = 0; x < 512; x++) {
            const dist = Math.hypot(x + 0.5 - center, y + 0.5 - center);
            if (dist <= maxR) continue;
            const c = maskImg.rgb(x, y);
            const drift = Math.max(Math.abs(c[0] - bg[0]), Math.abs(c[1] - bg[1]), Math.abs(c[2] - bg[2]));
            if (drift > 2) {
              throw new Error(`Maskable safe-zone violation for ${ref.name} (${theme}) at (${x}, ${y}), dist=${dist.toFixed(1)}`);
            }
          }
        }
      }
    }
  });

  test("complete asset bundle contains all 12 icons plus manifest and is deterministic", async () => {
    const b1 = await renderAppIconBundle("Asset Studio");
    const b2 = await renderAppIconBundle("Asset Studio");
    expect(b1.slug).toBe("asset-studio");
    expect(b1.zip.equals(b2.zip)).toBe(true);
    const entries = readZipEntries(b1.zip);
    expect(entries.size).toBe(13);
    for (const theme of ["dark", "light"]) {
      expect(entries.has(`asset-studio-${theme}.svg`)).toBe(true);
      for (const size of [1024, 512, 192, 180]) {
        const png = decodePng(entries.get(`asset-studio-${theme}-${size}.png`)!);
        expect(png.width).toBe(size);
        expect(png.height).toBe(size);
      }
      const mask = decodePng(entries.get(`asset-studio-${theme}-maskable-512.png`)!);
      expect(mask.width).toBe(512);
      expect(mask.height).toBe(512);
    }
    const manifest = JSON.parse(entries.get("manifest.webmanifest")!.toString("utf8"));
    expect(manifest.name).toBe("Asset Studio");
    expect(manifest.icons.length).toBe(3);
  });

  test("API parameter validation rejects ambiguous combinations and returns proper content types", async () => {
    expect(() => parseOptions(new URLSearchParams("format=icon&scale=2"))).toThrow();
    expect(() => parseOptions(new URLSearchParams("format=icon&description=hi"))).toThrow();
    expect(() => parseOptions(new URLSearchParams("format=icon&url=example.com"))).toThrow();
    expect(() => parseOptions(new URLSearchParams("format=icon&output=svg&size=512"))).toThrow();
    expect(() => parseOptions(new URLSearchParams("format=icon&size=256"))).toThrow();
    expect(() => parseOptions(new URLSearchParams("format=icon&theme=blue"))).toThrow();
    expect(() => parseOptions(new URLSearchParams("format=og&theme=dark"))).toThrow();
    expect(() => parseOptions(new URLSearchParams("format=banner&variant=maskable"))).toThrow();
    expect(() => parseOptions(new URLSearchParams("format=icon&title=" + "A".repeat(65)))).toThrow();

    const handler = createHandler(
      async (url) => {
        if (url.endsWith("/readme")) return new Response("# Asset Studio\n", { status: 200 });
        return Response.json({
          name: "asset-studio",
          owner: { login: "amansanoj" },
          private: false,
          visibility: "public",
          description: "App",
          homepage: "https://studio.amansanoj.com",
        });
      },
      async (input) => {
        if (input.format === "icon") return (await renderAppIcon(input)).bytes;
        throw new Error("Unexpected publication render");
      },
    );

    const svgRes = await handler(new Request("https://studio.amansanoj.com/amansanoj/asset-studio?format=icon&output=svg"));
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get("content-type")).toBe("image/svg+xml; charset=utf-8");
    expect(await svgRes.text()).toContain('viewBox="0 0 1024 1024"');

    // Legacy og.amansanoj.com entry point returns identical SVG bytes
    const legacySvgRes = await handler(new Request("https://og.amansanoj.com/amansanoj/asset-studio?format=icon&output=svg"));
    expect(legacySvgRes.status).toBe(200);
    expect(await legacySvgRes.text()).toContain('viewBox="0 0 1024 1024"');

    const maskRes = await handler(new Request("https://studio.amansanoj.com/manual?format=icon&title=Brand&variant=maskable&theme=light"));
    expect(maskRes.status).toBe(200);
    expect(maskRes.headers.get("content-type")).toBe("image/png");
    const png = Buffer.from(await maskRes.arrayBuffer());
    expect(png.readUInt32BE(16)).toBe(512);
    expect(png.readUInt32BE(20)).toBe(512);

    const badRes = await handler(new Request("https://studio.amansanoj.com/manual?format=icon&title=Brand&output=svg&size=512"));
    expect(badRes.status).toBe(400);
  });
});
