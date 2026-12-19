# ![Repo OG Generator](https://raw.githubusercontent.com/amansanoj/repo-og-generator/main/.github/assets/banner.png)

Generate Open Graph images, README banners and GitHub social previews from a public repository or your own text. The [Aman Sanoj design system](https://brand.amansanoj.com/) supplies the colors, monogram and publication geometry.

[Playground](https://og.amansanoj.com/) · [Documentation](https://og.amansanoj.com/docs/) · [API reference](https://og.amansanoj.com/docs/api/)

The playground runs Satori and Resvg WebAssembly in a dedicated browser worker. Once the first preview loads, manual edits, inspection and PNG downloads work offline in that tab. Reloads and new repository lookups need connectivity. Editing GitHub content reuses the selected metadata. Refresh requests it again, subject to caching.

Manual text stays in the browser and URL fragment until you share it. Opening a copied image URL sends its parameters to Cloudflare. External embeds and crawlers receive a real PNG from the same renderer without JavaScript.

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

Use [manual mode](https://og.amansanoj.com/manual?title=Pathwise&description=Board%20game) without a GitHub lookup. Explicit `title`, `owner`, `description` and `url` override repository values. Empty optional fields hide that text. The website is a label and is never fetched. Set `scale` between 0.1 and 3. Legacy single-segment links and `reponame` still work. Both retired variant values use the current design.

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

Legacy **paths** work on og.amansanoj.com. The old repo-og-generator.vercel.app hostname requires continued control of the Vercel deployment. Update embedded links before retiring it.

Cloudflare Workers Static Assets serves the site, guides, sample PNGs, fonts and WASM. The Worker handles metadata and external image URLs. The Cache API stores public metadata and normalized PNGs per data center for five minutes. No database, KV or R2 binding is required.

**Capacity:** Local uncached rendering exceeded the [Free plan](https://developers.cloudflare.com/workers/platform/limits/) CPU budget of 10 ms. Use adequate Workers CPU capacity for the public image API. Local editing does not consume that budget. Review usage and cost before enabling deployment.

1. In Cloudflare Workers & Pages, enable Workers, choose a workers.dev subdomain and copy your account ID. Create a custom token with **Account → Workers Scripts → Edit** for just that account. The workflow does not modify domains or DNS.
2. In GitHub **Settings → Environments**, create `production`, limit deployment branches to `main` and add environment secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. In **Settings → Secrets and variables → Actions → Variables**, set the repository variable `CLOUDFLARE_DEPLOY` to `true` when ready.
3. Run **Actions → Verify → Run workflow** on main, or push to main. Deployment depends on verification and checks the latest SHA inside a serialized job. Pull requests only verify. Leave Cloudflare Git integration disconnected.
4. At the workers.dev address check `/`, `/docs/`, `/api/config`, `/manual?title=Test` and `/amansanoj/brand`. In **Workers & Pages → repo-og-generator → Settings → Domains & Routes → Add → Custom Domain**, enter `og.amansanoj.com`. Confirm the DNS change in the active Cloudflare zone, wait for TLS and repeat the checks. Forks should replace the canonical origin throughout the project.
5. Public GitHub lookups work without credentials. For higher quotas, add a read-only public metadata token as a **Secret** named `GITHUB_TOKEN` under Worker **Settings → Variables and Secrets**. Deploy the change. Use ignored `.dev.vars` locally. Keep this separate from GitHub Actions credentials.

The [renderer](src/render.ts) adapts [the upstream publication source](https://github.com/amansanoj/brand/blob/5d297ccf275963936a8b8fe20b2a531c6a75c94a/docs/src/lib/og.ts). Compare upstream geometry, typography and metadata on brand upgrades. Run `bun run assets` after changing the renderer or guide titles, review the PNGs and commit them. The [repository social image](.github/assets/github-social-preview.png) is ready to upload. Latin fonts are bundled locally. Unsupported graphemes become middle dots.

## License

[MIT](LICENSE) · Aman Sanoj
