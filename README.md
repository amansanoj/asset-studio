# ![Asset Studio](https://studio.amansanoj.com/amansanoj/asset-studio?format=banner)

Generate publication images and application icons using the [Aman Sanoj design system](https://brand.amansanoj.com/). The brand foundation supplies the colors, monogram, Editorial Signature Grid and publication geometry.

[Playground](https://studio.amansanoj.com/playground/) · [Overview](https://studio.amansanoj.com/) · [API reference](https://studio.amansanoj.com/api-reference/)

The playground runs Satori and Resvg WebAssembly in a dedicated browser worker. Once the first preview loads, manual edits, inspection and PNG downloads work offline in that tab. Reloads and new repository lookups need connectivity. Editing GitHub content reuses the selected metadata. Refresh requests it again, subject to caching.

Manual text stays in the current browser tab until you share it. Opening a copied image URL sends its parameters to Cloudflare. External embeds and crawlers receive a real PNG from the same renderer without JavaScript.

## Quick start

Replace `github.com` in a public repository URL with `studio.amansanoj.com`. For example, embed this live banner in a README.

```md
![Asset Studio](https://studio.amansanoj.com/amansanoj/asset-studio?format=banner)
```

| Format | Dimensions | Example |
| --- | --- | --- |
| Open Graph | 1200 × 630 | [Repository](https://studio.amansanoj.com/amansanoj/asset-studio) |
| README banner | 1200 × 400 | [Custom title](https://studio.amansanoj.com/amansanoj/asset-studio?format=banner&title=Asset%20Studio) |
| GitHub social preview | 1280 × 640 | [Downloadable PNG](https://studio.amansanoj.com/amansanoj/asset-studio?format=github) |
| Application icon | 1024 × 1024 (`512`, `192`, `180`, SVG) | [Dark PNG](https://studio.amansanoj.com/amansanoj/asset-studio?format=icon) · [SVG](https://studio.amansanoj.com/amansanoj/asset-studio?format=icon&output=svg) |

Download the GitHub PNG and upload it in **Repository Settings → General → Social preview**. GitHub stores a static image. Upload a new one when the content changes.

Use [manual mode](https://studio.amansanoj.com/manual?title=Asset%20Studio&description=Generate%20publication%20images%20and%20application%20icons%20using%20the%20Aman%20Sanoj%20design%20system.&url=studio.amansanoj.com) without a GitHub lookup. Explicit `title`, `description` and `url` override repository values. Empty optional fields hide that text. Protocol prefixes on `url` are stripped when rendered. The website is a label and is never fetched. Set `scale` between 0.1 and 3 for publication formats.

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

Cloudflare Workers Static Assets serves the site, guides, sample PNGs, fonts and WASM. The Worker handles metadata and external image URLs. The Cache API stores public metadata and normalized PNGs per data center for five minutes. No database, KV or R2 binding is required.

**Capacity:** Local uncached rendering exceeded the [Free plan](https://developers.cloudflare.com/workers/platform/limits/) CPU budget of 10 ms. Use adequate Workers CPU capacity for the public image API. Local editing does not consume that budget. Review usage and cost before enabling deployment.

Connect this repository in Cloudflare Workers & Pages → Settings → Builds. Set the production branch to `main`, use the root directory, and set the build command to `bun install --frozen-lockfile && bun run build`. Set `NODE_VERSION=24`, `BUN_VERSION=1.4.5` and `SKIP_DEPENDENCY_INSTALL=1`. The build command installs dependencies once from the lockfile. Use `bun run deploy` as the deploy command. Cloudflare builds and deploys directly from GitHub. GitHub Actions verifies the code.

Assign `studio.amansanoj.com` as the primary custom domain on the `asset-studio` Worker under Domains & Routes. Retain `og.amansanoj.com` on the same Worker as a compatibility alias so existing README banners and external integrations continue working with identical paths, query parameters and responses. Public lookups work without credentials. For higher quotas, set the Worker runtime secret `ASSET_STUDIO_PROD_PUBLIC_METADATA_RO` to a fine-grained PAT (`asset-studio-prod-public-metadata-ro`) scoped to read public repository metadata. Use ignored `.dev.vars` locally. See the [self-hosting guide](https://studio.amansanoj.com/self-hosting/) for checks and limits.

The [renderer](src/render.ts) adapts [the upstream publication source](https://github.com/amansanoj/brand/blob/a38eba0/docs/src/lib/og.ts). Compare upstream geometry, typography and metadata on brand upgrades. Run `bun run assets` after changing the renderer or guide titles, review the PNGs and commit them. The [repository social image](.github/assets/github-social-preview.png) is ready to upload. Latin fonts are bundled locally. Unsupported graphemes become middle dots.

## License

[MIT](LICENSE) · Aman Sanoj
