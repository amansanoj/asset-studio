import { expect, test } from "bun:test";
import { crc32, inflateSync } from "node:zlib";
import tokens from "@amansanoj/brand/tokens" with { type: "json" };
import { render, type RenderInput } from "../scripts/local.js";

const fixture: RenderInput = {
  format: "og",
  owner: "amansanoj",
  title: "brand",
  description: "Design system",
  url: "brand.amansanoj.com",
  scale: 1,
};

function inspect(png: Buffer) {
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  let offset = 8;
  const chunks: string[] = [];
  const text: string[] = [];
  const compressed: Buffer[] = [];
  while (offset < png.length) {
    const size = png.readUInt32BE(offset);
    const end = offset + 8 + size;
    const type = png.toString("ascii", offset + 4, offset + 8);
    const data = png.subarray(offset + 8, end);
    expect(crc32(png.subarray(offset + 4, end))).toBe(png.readUInt32BE(end));
    chunks.push(type);
    if (type === "tEXt") text.push(data.toString("latin1"));
    if (type === "IDAT") compressed.push(data);
    offset = end + 4;
  }
  expect(offset).toBe(png.length);
  expect(chunks.join(" ")).toMatch(/^IHDR tEXt tEXt (IDAT )+IEND$/);
  expect(text[0]).toBe("Software\0Repo OG Generator");
  expect(text[1]).toStartWith("Description\0");
  expect(text[1]).not.toMatch(/version|timestamp|buildId/i);
  const spec = JSON.parse(text[1]!.slice(12));
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20);
  expect(spec.canvas).toEqual([width, height]);
  return { spec, compressed, width, height };
}

// Decode the Sub-filtered RGBA scanlines emitted by the pinned Resvg encoder.
// Compare all artwork pixels against the independent color values from the brand.
function verifyPixels(image: ReturnType<typeof inspect>) {
  const { spec, compressed, width, height } = image;
  const pixels = inflateSync(Buffer.concat(compressed));
  const stride = width * 4 + 1;
  expect(pixels.length).toBe(height * stride);
  for (let y = 0; y < height; y++) {
    const start = y * stride;
    if (pixels[start] !== 1) throw Error("Expected Sub filter");
    for (let i = start + 5; i < start + stride; i++)
      pixels[i] = (pixels[i]! + pixels[i - 4]!) & 255;
  }
  const { dark, light } = tokens.color.hex;
  const palette = [
    light.base.primary,
    dark.base.background,
    dark.base.text,
    dark.base.primary,
    dark.base.secondary,
  ];
  let total = 0;
  for (const [i, r] of spec.artwork.rectangles.entries()) {
    const rgba = parseInt(palette[i]!.slice(1) + "ff", 16);
    expect(r.area).toBe(r.width * r.height);
    total += r.area;
    for (let y = r.y; y < r.y + r.height; y++) {
      for (let x = r.x; x < r.x + r.width; x++) {
        if (pixels.readUInt32BE(y * stride + 1 + 4 * x) !== rgba)
          throw Error("Incorrect artwork pixel at " + x + "," + y);
      }
    }
  }
  expect(total).toBe((width - Math.round((width * 5) / 8)) * height);
  expect(
    pixels
      .subarray(0, stride * Math.round(height * 0.3))
      .includes(Buffer.from(dark.base.primary.slice(1) + "ff", "hex")),
  ).toBeTrue();
}

for (const [format, width, height] of [
  ["og", 1200, 630],
  ["banner", 1200, 400],
  ["github", 1280, 640],
] as const) {
  test(
    format +
      " is reproducible and every artwork pixel matches the embedded construction",
    async () => {
      const input = { ...fixture, format };
      const png = await render(input);
      expect((await render(input)).equals(png)).toBeTrue();
      const image = inspect(png);
      verifyPixels(image);
      const { spec } = image;
      expect(spec.canvas).toEqual([width, height]);
      expect(spec.format).toBe(format);
      expect(spec.regions.content.width).toBe((width * 5) / 8);
      expect(spec.lockup.logo.height / spec.lockup.logo.width).toBeCloseTo(
        167 / 300,
        6,
      );
      expect(spec.text.title.lineCount).toBe(1);
      expect(spec.typography.display).toBe("Instrument Sans 600");
      expect(spec.typography.ui).toBe("Geist 500");
      expect(spec.colors.secondary.oklch).toBe(
        tokens.color.dark.base.secondary,
      );
      if (format === "og") {
        expect(spec.artwork.areas).toMatchObject({
          navy: 94500,
          lightBlue: 56700,
          gold: 37800,
          neutralDark: 47250,
          neutralLight: 47250,
        });
        expect(spec.artwork.resolvedRatios).toMatchObject({
          primaryShare: 0.8,
          secondaryShare: 0.2,
          chromaticToNeutral: 2,
        });
      }
    },
  );
}

for (const title of [
  "@organization/long-package-name",
  "W".repeat(120),
  "multiple-words-and-many-hyphens",
]) {
  test(
    "measured text remains inside the shortest frame for " + title.slice(0, 24),
    async () => {
      const { spec } = inspect(
        await render({
          ...fixture,
          format: "banner",
          title,
          owner: "w".repeat(60),
          url: "x".repeat(250),
          description: "Long description ".repeat(20),
        }),
      );
      const { text, lockup, safeArea } = spec;
      expect(text.title.lineCount).toBe(2);
      expect(text.title.y).toBeGreaterThanOrEqual(
        lockup.logo.y + lockup.logo.height + 40,
      );
      expect(text.title.bottomAnchorY).toBeLessThan(text.description.y);
      expect(text.description.y + text.description.blockHeight).toBeLessThan(
        text.url.y,
      );
      expect(text.url.y + text.url.blockHeight).toBeLessThanOrEqual(
        safeArea.y + safeArea.height,
      );
      expect(
        lockup.packageName.x + lockup.packageName.width,
      ).toBeLessThanOrEqual(safeArea.x + safeArea.width);
      for (const block of [text.title, text.description, text.url])
        expect(Math.max(...block.lineWidths)).toBeLessThanOrEqual(
          safeArea.width - 4,
        );
      expect(text.url.lines[0]).toEndWith("…");
    },
  );
}
test("Latin text is normalized and unsupported graphemes are substituted offline", async () => {
  const { spec } = inspect(
    await render({
      ...fixture,
      title: "Cafe\u0301 👩‍🚀",
      description: "",
      owner: "",
      url: "",
      scale: 0.51,
    }),
  );
  expect(spec.text.title.lines).toEqual(["Café ·"]);
  expect(spec.text.description).toBeNull();
  expect(spec.lockup.packageName).toBeNull();
  expect(spec.text.url).toBeNull();
  expect(spec.canvas).toEqual([612, 321]);
});
test("unsupported output dimensions are rejected before rendering", async () => {
  await expect(render({ ...fixture, scale: 3.01 })).rejects.toThrow();
  await expect(render({ ...fixture, scale: 0 })).rejects.toThrow();
});

test('concurrent initialization shares one engine per isolate', async () => {
  const { initialize } = await import('../src/render.js')
  await render(fixture)
  const fail = async () => { throw Error('initialized twice') }
  const first = initialize(fail)
  expect(initialize(fail)).toBe(first)
  await first
})

test('.github description fits cleanly without truncation across all formats', async () => {
  const desc = 'GitHub profile README with generated SVG headers and public contribution calendars.'
  for (const format of ['og', 'banner', 'github'] as const) {
    const { spec } = inspect(await render({
      format,
      owner: 'amansanoj',
      title: '.github',
      description: desc,
      url: 'github.com/amansanoj',
      scale: 1,
    }))
    expect(spec.text.description.truncated).toBe(false)
    expect(spec.text.description.lines.join(' ')).toBe(desc)
    expect(spec.text.description.size).toBe(format === 'banner' ? 24 : 32)
    expect(spec.text.title.size).toBe(format === 'banner' ? 80 : 96)
    expect(spec.text.title.truncated).toBe(false)
  }
})

test('long descriptions truncate at word boundaries and set truncated metadata', async () => {
  const longDesc = 'A comprehensive documentation-first repository utility for generating deterministic Open Graph images, README banners, and GitHub social previews with mathematical proportions and accessible metadata inspection across every format.'
  for (const format of ['og', 'banner', 'github'] as const) {
    const { spec } = inspect(await render({
      ...fixture,
      format,
      description: longDesc,
    }))
    expect(spec.text.description.truncated).toBe(true)
    const lastLine = spec.text.description.lines.at(-1) as string
    expect(lastLine).toEndWith('…')
    for (const block of [spec.text.title, spec.text.description, spec.text.url]) {
      if (block) expect(Math.max(...block.lineWidths)).toBeLessThanOrEqual(spec.safeArea.width - 4)
    }
  }
})

test('lockup shows repository name without @owner prefix and adapts long names', async () => {
  // Standard repository name uses canonical 40px without @ prefix.
  const std = inspect(await render({
    format: 'og',
    owner: 'amansanoj',
    lockup: 'repo-og-generator',
    title: 'Repo OG Generator',
    description: 'Social images for GitHub repositories',
    url: 'og.amansanoj.com',
    scale: 1,
  }))
  expect(std.spec.lockup.packageName.text).toBe('repo-og-generator')
  expect(std.spec.lockup.packageName.fontSize).toBe(40)
  expect(std.spec.lockup.packageName.truncated).toBe(false)

  // Empty explicit lockup hides the label even when owner metadata is present.
  const hidden = inspect(await render({
    ...fixture,
    lockup: '',
  }))
  expect(hidden.spec.lockup.packageName).toBeNull()

  // Legacy owner-only caller falls back without adding @.
  const legacy = inspect(await render({
    ...fixture,
    lockup: undefined,
    owner: 'amansanoj',
  }))
  expect(legacy.spec.lockup.packageName.text).toBe('amansanoj')

  // Unusually long repository name steps down deterministically before truncating.
  const longName = inspect(await render({
    ...fixture,
    lockup: 'extremely-long-repository-name-for-lockup-fitting',
  }))
  expect(longName.spec.lockup.packageName.fontSize).toBeLessThan(40)
  expect(longName.spec.lockup.packageName.x + longName.spec.lockup.packageName.width).toBeLessThanOrEqual(
    longName.spec.safeArea.x + longName.spec.safeArea.width,
  )
})
