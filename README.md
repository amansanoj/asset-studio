# ![Repo OG Generator](https://raw.githubusercontent.com/amansanoj/repo-og-generator/main/.github/assets/banner.png)

Generate Open Graph images, README banners and GitHub social previews from a public repository or your own text. The [Aman Sanoj design system](https://brand.amansanoj.com/) supplies the colors, monogram and publication geometry.

[Playground](https://og.amansanoj.com/playground/) · [Overview](https://og.amansanoj.com/) · [API reference](https://og.amansanoj.com/api-reference/)

The playground runs Satori and Resvg WebAssembly in a dedicated browser worker. Once the first preview loads, manual edits, inspection and PNG downloads work offline in that tab. Reloads and new repository lookups need connectivity. Editing GitHub content reuses the selected metadata. Refresh requests it again, subject to caching.

Manual text stays in the current browser tab until you share it. Opening a copied image URL sends its parameters to Cloudflare. External embeds and crawlers receive a real PNG from the same renderer without JavaScript.

## Quickstart

Replace `github.com` in a public repository URL with `og.amansanoj.com`. For example, embed this live banner in a README.

```md
![Brand design system](https://og.amansanoj.com/amansanoj/brand?format=banner)
```

| Format | Pixels at 1× | Example |
| --- | --- | --- |
| Open Graph | 1200 × 630 | [Repository](https://og.amansanoj.com/amansanoj/brand) |
| README | 1200 × 400 | [Custom title](https://og.amansanoj.com/amansanoj/brand?format=banner&title=Design%20system) |
| GitHub social preview | 1280 × 640 | [Downloadable PNG](https://og.amansanoj.com/amansanoj/brand?format=github) |

Download the GitHub PNG and upload it in **Repository Settings → General → Social preview**. GitHub stores a static image. Upload a new one when the content changes.

Use [manual mode](https://og.amansanoj.com/manual?title=repo-og-generator&description=Social%20images%20for%20GitHub%20repositories&url=og.amansanoj.com) without a GitHub lookup. Explicit `title`, `description` and `url` override repository values. Empty optional fields hide that text. Protocol prefixes on `url` are stripped when rendered. Legacy `owner`, `lockup`, single-segment links and `reponame` remain accepted for backward compatibility. The website is a label and is never fetched. Set `scale` between 0.1 and 3. Both retired variant values use the current design.

## Development

Use Node.js 24 and Bun 1.4.5. The development command builds Astro and serves the application on port 3000 with Wrangler and workerd. Restart it after editing static pages.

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
bun run bundle
node scripts/runtime.mjs
node scripts/browser.mjs
node scripts/parity.mjs
```

## Hosting and maintenance

Legacy image paths work on og.amansanoj.com. Update embedded URLs to use this hostname.

Cloudflare Workers Static Assets serves the site, guides, sample PNGs, fonts and WASM. The Worker handles metadata and external image URLs. The Cache API stores public metadata and normalized PNGs per data center for five minutes. No database, KV or R2 binding is required.

**Capacity:** Local uncached rendering exceeded the [Free plan](https://developers.cloudflare.com/workers/platform/limits/) CPU budget of 10 ms. Use adequate Workers CPU capacity for the public image API. Local editing does not consume that budget. Review usage and cost before enabling deployment.

Connect this repository in Cloudflare Workers & Pages → Settings → Builds. Set the production branch to `main`, use the root directory, and set the build command to `bun install --frozen-lockfile && bun run build`. Set `NODE_VERSION=24`, `BUN_VERSION=1.4.5` and `SKIP_DEPENDENCY_INSTALL=1`. The build command installs dependencies once from the lockfile. Use `bun run deploy` as the deploy command. Cloudflare builds and deploys directly from GitHub. GitHub Actions verifies the code.

Keep `og.amansanoj.com` assigned to the Worker under Domains & Routes. Public lookups work without credentials. For higher quotas, set the Worker runtime secret `REPO_OG_PROD_PUBLIC_METADATA_RO` to a fine-grained PAT (`repo-og-prod-public-metadata-ro`) scoped to read public repository metadata. Use ignored `.dev.vars` locally. See the [self-hosting guide](https://og.amansanoj.com/self-hosting/) for checks and limits.

The [renderer](src/render.ts) adapts [the upstream publication source](https://github.com/amansanoj/brand/blob/5d297ccf275963936a8b8fe20b2a531c6a75c94a/docs/src/lib/og.ts). Compare upstream geometry, typography and metadata on brand upgrades. Run `bun run assets` after changing the renderer or guide titles, review the PNGs and commit them. The [repository social image](.github/assets/github-social-preview.png) is ready to upload. Latin fonts are bundled locally. Unsupported graphemes become middle dots.

## License

[MIT](LICENSE) · Aman Sanoj
