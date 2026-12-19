# ![Repo OG Generator](https://raw.githubusercontent.com/amansanoj/repo-og-generator/main/.github/assets/banner.png)

Generate Open Graph images, README banners and GitHub social previews from a public repository or your own text. The [Aman Sanoj design system](https://brand.amansanoj.com/) supplies the colors, monogram and publication geometry.

[Playground](https://repo-og-generator.vercel.app/) · [Documentation](https://repo-og-generator.vercel.app/docs/) · [API reference](https://repo-og-generator.vercel.app/docs/api/)

## Quickstart

Replace `github.com` in a public repository URL with `repo-og-generator.vercel.app`. For example, embed this live banner in a README.

```md
![Brand design system](https://repo-og-generator.vercel.app/amansanoj/brand?format=banner)
```

| Format | Pixels at 1× | Example |
| --- | --- | --- |
| Open Graph | 1200 × 630 | [Repository](https://repo-og-generator.vercel.app/amansanoj/brand) |
| README | 1200 × 400 | [Custom title](https://repo-og-generator.vercel.app/amansanoj/brand?format=banner&title=Design%20system) |
| GitHub social preview | 1280 × 640 | [Downloadable PNG](https://repo-og-generator.vercel.app/amansanoj/brand?format=github) |

Download the GitHub PNG and upload it in **Repository Settings → General → Social preview**. GitHub stores a static image. Upload a new one when the content changes.

Use [manual mode](https://repo-og-generator.vercel.app/manual?title=Pathwise&description=Board%20game) without a GitHub lookup. Explicit `title`, `owner`, `description` and `url` override repository values. Empty optional fields hide that text. The website is a label and is never fetched. Set `scale` between 0.1 and 3. Legacy single-segment links and `reponame` still work. Both retired variant values use the current design.

## Development

Use Node.js 24 and Bun 1.4.5. The Astro development server listens on port 3000 and runs the same handler as the Vercel function.

```sh
bun install --frozen-lockfile
bun run dev
```

In another terminal run the following checks. The browser test uses a local server. Set `CHROMIUM_PATH` to use an existing Chromium installation instead of installing Playwright’s binary.

```sh
bun run check
bun test
bun run build
bun run playwright install chromium
node scripts/browser.mjs
```

## Hosting and maintenance

Import the root on Vercel with the Other preset and Node 24. Keep the install, output and function settings in [vercel.json](vercel.json). The static distribution alone cannot serve dynamic images. Public GitHub calls need no token. For higher quotas, set a sensitive server-only `GITHUB_TOKEN` with read-only public metadata access and redeploy. Configure request limits at the hosting edge.

Verify `/docs/`, `/api/config`, `/manual?title=Test` and `/amansanoj/brand` at the assigned deployment URL. Add `og.amansanoj.com` under Project Settings → Domains, then set the exact CNAME target Vercel shows for `og` at the DNS provider. Wait for TLS and repeat the checks. Keep the Vercel alias active. Forks should set their own origin in Astro config, robots, the distribution checks and asset script.

The [renderer](src/render.ts) adapts [the upstream publication source](https://github.com/amansanoj/brand/blob/5d297ccf275963936a8b8fe20b2a531c6a75c94a/docs/src/lib/og.ts). Compare upstream geometry, typography and metadata on brand upgrades. Run `bun run assets` after changing the renderer or guide titles, review the PNGs and commit them. The [repository social image](.github/assets/github-social-preview.png) is ready to upload. Latin fonts are bundled locally. Unsupported graphemes become middle dots.

## License

[MIT](LICENSE) · Aman Sanoj
