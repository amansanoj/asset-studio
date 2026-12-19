import { formats, parameters, reserved, type Format } from '../schema.js'

type Section = {
  id: string
  heading: string
  paragraphs: string[]
  code?: string
  request?: string
  preview?: Format
  rows?: string[][]
  link?: [string, string]
}

export type Guide = {
  group: string
  slug: string
  title: string
  description: string
  sections: Section[]
}

export const pathFor = (guide: Guide) => guide.slug ? '/docs/' + guide.slug + '/' : '/docs/'
const repo = '/amansanoj/brand'
const example = '/manual?owner=amansanoj&title=brand&description=Personal%20design%20system&url=brand.amansanoj.com'

export const guides: Guide[] = [
  {
    group: 'Getting started', slug: '', title: 'Quickstart',
    description: 'Turn a public GitHub repository into a share image with a single URL.',
    sections: [
      {
        id: 'first-image', heading: 'Generate your first image',
        paragraphs: [
          'Replace github.com in a public repository URL with the host of this generator. Keep the owner and repository name. Open the result in your browser to get a PNG.',
        ],
        request: repo,
        link: ['/docs/usage/', 'Customize repository content'],
      },
      {
        id: 'playground', heading: 'Try it in the playground',
        paragraphs: [
          'Paste a GitHub URL or owner/repository into the GitHub input. Choose a format, check the preview at a small size and adjust the title if it wraps awkwardly. Download the PNG for a fixed snapshot or copy the URL for a live image.',
          'The playground renders in a dedicated browser worker. The first preview loads Satori layout, Resvg WebAssembly and local fonts. Once the first image appears, keep the tab open to edit, inspect and download manual images offline. A reload, a new repository or recovery after a worker failure can require a connection.',
          'Selecting a repository requests only public metadata. Edits reuse that selection. Refresh asks the metadata endpoint again and can return its cached result. Manual inputs stay in the tab and its URL fragment. Anyone with that fragment can read them. Opening or embedding a copied image URL sends its parameters to the image service.',
          'This example uses manual text so you can reproduce it without a GitHub account or an API request to GitHub.',
        ],
        request: example, preview: 'og',
        link: ['/', 'Open the playground'],
      },
      {
        id: 'where', heading: 'Choose where to publish',
        paragraphs: [
          'Use Open Graph for a page shared on social networks, a banner for the top of a README and a GitHub social preview for the image GitHub shows when people share your repository.',
          'Include a short text alternative with the project name and purpose. Keep essential instructions in ordinary text so people using screen readers or blocking images can still access them.',
        ],
        link: ['/docs/formats/', 'Get embed code for each format'],
      },
    ],
  },
  {
    group: 'Getting started', slug: 'usage', title: 'Content and overrides',
    description: 'Pick which fields follow GitHub and which stay under your control.',
    sections: [
      {
        id: 'github', heading: 'Read a public repository',
        paragraphs: [
          'The generator uses the owner login, repository name, description and homepage. It only queries GitHub. A homepage is a printed label and never a source of remote artwork.',
          'To check the underlying values before rendering, open the metadata endpoint. Private and missing repositories both return 404.',
        ],
        request: '/api/meta' + repo,
      },
      {
        id: 'overrides', heading: 'Replace or hide a field',
        paragraphs: [
          'An explicit value wins over GitHub, then defaults fill any gaps. Omit a key to inherit its value. An empty optional field hides it. This request changes the title and removes the homepage while keeping the repository description.',
        ],
        request: repo + '?title=Design%20system&url=',
      },
      {
        id: 'manual', heading: 'Generate without GitHub',
        paragraphs: [
          'Use manual mode for unpublished projects or when you want consistent text between releases. Supply a title and include only the supporting fields you need. When you share a dynamic URL the inputs are public and may appear in caches and logs. Share the downloaded file to avoid sending the request.',
        ],
        request: '/manual?title=Field%20notes&description=A%20guide%20to%20local%20plants',
      },
      {
        id: 'encoding', heading: 'Encode values once',
        paragraphs: [
          'Use URLSearchParams to keep plus signs and ampersands inside a value. An unescaped ampersand starts a new parameter.',
        ],
        code: "const image = new URL('/manual', location.origin)\nimage.searchParams.set('title', 'C++ & Rust')\nimage.searchParams.set('format', 'banner')\nconsole.log(image.href)",
      },
    ],
  },
  {
    group: 'Getting started', slug: 'formats', title: 'Publication formats',
    description: 'Embed a live banner, set up a link preview or export a file for GitHub.',
    sections: (Object.keys(formats) as Format[]).map((format) => {
      const {label, width, height} = formats[format]
      return {
        id: format, heading: label, preview: format,
        request: example + '&format=' + format,
        paragraphs: [
          width + ' × ' + height + ' pixels at scale 1.',
          {
            og: 'Add these tags to the head of your page and use a publicly accessible absolute image URL. Check your deployed page with a social preview debugger after changing its metadata.',
            banner: 'Place this Markdown near the top of your README. The live image follows changes to the repository after caches refresh. For a permanent snapshot, download the PNG, commit it and use its relative path instead.',
            github: 'Open the image and save the PNG, or download it from the playground. In your repository, open Settings → General → Social preview → Edit → Upload an image. Select the file and confirm the crop. GitHub requires a static upload. A dynamic URL cannot replace the configured preview. Upload again after changing the design or text.',
          }[format],
        ],
        code: {
          og: '<meta property="og:image" content="{origin}/amansanoj/brand">\n<meta property="og:image:alt" content="Brand design system by Aman Sanoj">',
          banner: '![Brand design system by Aman Sanoj]({origin}/amansanoj/brand?format=banner)',
          github: undefined,
        }[format],
      }
    }),
  },
  {
    group: 'Reference', slug: 'api', title: 'API reference',
    description: 'Build public image URLs, check metadata and handle errors from the generator.',
    sections: [
      {
        id: 'endpoints', heading: 'Endpoints',
        paragraphs: ['Use GET without credentials. HEAD returns the corresponding headers without a body. Successful image requests return 200 with image/png. Metadata and configuration return JSON.'],
        rows: [
          ['Path', 'Response'],
          ['/{owner}/{repo}', 'PNG using public GitHub data and optional overrides.'],
          ['/manual', 'PNG from explicit inputs. No GitHub request.'],
          ['/api/meta/{owner}/{repo}', 'Public owner, title, description and URL fields.'],
          ['/api/config', 'Supported formats, dimensions and query parameters.'],
        ],
        request: '/api/config',
      },
      {
        id: 'parameters', heading: 'Query parameters',
        paragraphs: ['Use each key once. Unknown keys, control characters and blank titles are rejected. Text limits count UTF-16 code units, so some emoji count twice. Scale changes the output dimensions while preserving layout. At scale 3 the largest canvas is 3840 × 1920.'],
        rows: [
          ['Name', 'Behavior'],
          ...Object.entries(parameters).map(([key, field]) => [key, field.description +
            ('maxLength' in field ? ' Up to ' + field.maxLength + ' characters.' : '')]),
        ],
        request: repo + '?format=banner&title=Brand&scale=2',
      },
      {
        id: 'identifiers', heading: 'Repository identifiers',
        paragraphs: [
          'Use 1 to 39 ASCII letters, digits or internal single hyphens for an owner. Repository names accept up to 100 letters, digits, periods, underscores or hyphens. A single or double dot cannot be a name.',
          'Reserved owner paths include ' + reserved.join(', ') + '. Use manual mode for names that conflict with site routes.',
        ],
      },
      {
        id: 'errors', heading: 'Errors and retries',
        paragraphs: ['Check HTTP status before reading an image. API errors return JSON with a human-readable error string. Platform routing errors may come from the hosting provider.'],
        rows: [
          ['Status', 'Next step'],
          ['400', 'Check required fields, parameter limits and number syntax.'],
          ['404', 'Check the URL and verify public access to the repository.'],
          ['405', 'Switch to GET.'],
          ['414', 'Shorten the URL to at most 4096 characters.'],
          ['429', 'Wait for the GitHub request limit to reset. Honor Retry-After.'],
          ['500', 'Try a shorter manual title. Report persistent rendering errors.'],
          ['502 / 504', 'GitHub failed or timed out. Check for a renamed repository, retry later or switch to manual mode.'],
          ['503', 'The instance is busy. Wait for Retry-After before trying again.'],
        ],
      },
      {
        id: 'legacy', heading: 'Backward compatibility',
        paragraphs: [
          'Move existing paths and queries to og.amansanoj.com. Links using repo-og-generator.vercel.app depend on retaining the former Vercel deployment. Cloudflare cannot serve that hostname.',
          'A single repository name still generates a manual image. Existing /api?reponame=demo and /api/index?reponame=demo links use reponame as a title alias. An explicit title takes precedence. Keep description, url and scale in older links. Legacy variant values such as accent use the current publication design.',
          'For new integrations use /manual with title, or specify both owner and repository in the path for automatic updates.',
        ],
        request: '/awesome-repo?description=wd&url=aman.com&variant=accent',
      },
    ],
  },
  {
    group: 'Reference', slug: 'design', title: 'Publication design',
    description: 'Read the construction of a PNG from its pixels and its embedded specification.',
    sections: [
      {
        id: 'geometry', heading: 'The 5∶3 grid',
        paragraphs: [
          'Five eighths of the canvas hold the editorial content. The remaining three eighths hold the artwork. At 1200 × 630, that gives text 750 pixels and the artwork 450. A 64-pixel inset on each side leaves 622 pixels for each line.',
          'The spacing sequence starts at 8 and 16 pixels. Each subsequent step adds its two predecessors, giving 24, 40, 64 and 104. The shorter README banner uses a reduced vertical inset.',
        ],
        request: example, preview: 'og',
      },
      {
        id: 'color', heading: 'Color distribution',
        paragraphs: [
          'The artwork uses three horizontal rows. A solid navy row sits above two equal neutral blocks. The bottom row splits light blue and gold in a 3∶2 ratio. At the base Open Graph size each row is 210 pixels high.',
          'Exclude neutral areas when computing the chromatic ratio. Navy, light blue and gold have relative areas of 5, 3 and 2. The two blues together occupy 80% of the colored artwork. Rounding to whole pixels can change that fraction slightly.',
        ],
        link: ['https://brand.amansanoj.com', 'Explore the brand specification'],
      },
      {
        id: 'typography', heading: 'Type and fitting',
        paragraphs: [
          'The renderer measures Instrument Sans 600 titles and Geist 500 supporting text with local fonts. A second title line carries a 4∶3 cost, so a modest size reduction can keep a phrase together. Spaces and separators offer breaks before the renderer splits a word.',
          'Keep the most useful words first. Long text can end in an ellipsis. Unsupported glyphs, including emoji, use a middle dot. Check the result at thumbnail size before publishing.',
        ],
      },
      {
        id: 'metadata', heading: 'Inspect PNG metadata',
        paragraphs: [
          'Open the inspector in the playground to check coordinates, title measurements and canonical colors. The PNG itself contains the construction data as JSON in its Description text chunk. Use the original download because image optimizers can strip ancillary chunks.',
          'With ExifTool and jq installed, run this command against the saved file.',
        ],
        code: 'exiftool -b -PNG:Description image.png | jq .',
      },
    ],
  },
  {
    group: 'Engineering', slug: 'self-hosting', title: 'Self-hosting',
    description: 'Run the generator locally, configure GitHub access and deploy to Cloudflare Workers.',
    sections: [
      {
        id: 'development', heading: 'Local development',
        paragraphs: [
          'Install Node.js 24 and Bun 1.4.5. The development command builds Astro and starts Wrangler on port 3000. Rebuild after editing the static pages. A static file server alone cannot generate PNGs.',
        ],
        code: 'git clone https://github.com/amansanoj/repo-og-generator.git\ncd repo-og-generator\nbun install --frozen-lockfile\nbun run dev',
      },
      {
        id: 'authentication', heading: 'GitHub authentication',
        paragraphs: [
          'Start without credentials for public repositories. If you need additional request capacity, create a fine-grained GitHub token for public repositories with read-only metadata access. Give it a short expiration. Export GITHUB_TOKEN in the server process and restart development.',
          'In Workers & Pages, open repo-og-generator → Settings → Variables and Secrets. Add GITHUB_TOKEN as a Secret and deploy. For local use set it in .dev.vars. Neither the browser nor the deployment job needs that token.',
        ],
      },
      {
        id: 'deployment', heading: 'Deploy to Cloudflare',
        paragraphs: [
          'Enable Workers on your account and select a workers.dev subdomain. Copy the account ID. Create a custom API token with Account → Workers Scripts → Edit restricted to that account. No DNS or zone permission is needed for this workflow.',
          'In GitHub Settings → Environments create production, restrict it to main and add CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID as environment secrets. Set the repository Actions variable CLOUDFLARE_DEPLOY to true. Run Verify on main. Only the latest verified main commit can deploy. Leave the variable unset to run verification alone.',
          'Check the workers.dev address at /, /docs/, /api/config and /manual?title=Test. In the Worker settings choose Domains & Routes → Add → Custom Domain. Enter og.amansanoj.com in an active Cloudflare zone, confirm DNS and wait for TLS. Forks should update the canonical origin and asset labels. No provider Git integration is needed.',
        ],
      },
      {
        id: 'limits', heading: 'Plan for cache misses',
        paragraphs: [
          'Static pages and local edits avoid rendering on Workers. External image embeds require a server render on a cache miss. Local workerd measurements exceeded the Free plan’s 10 ms CPU budget. Plan for Workers Paid for reliable dynamic images. No subscription is activated by this project.',
          'The isolate memory limit is 128 MB. Test your largest scale and monitor CPU and memory errors in Workers observability. Local process memory includes the emulator and cannot establish production isolate usage.',
        ],
        link: ['https://developers.cloudflare.com/workers/platform/limits/', 'Cloudflare platform limits'],
      },
      {
        id: 'caching', heading: 'Caching and freshness',
        paragraphs: [
          'GitHub metadata can stay in a warm instance for five minutes before revalidation with an ETag when available. If revalidation fails, the generator returns an error instead of serving stale repository details. The Cloudflare Cache API stores public metadata and PNGs for five minutes per data center. All resolved fields, scale and format identify the image. A warm isolate keeps up to 64 images within 4 MiB. Browsers can reuse images for one minute. Hashed rendering assets are immutable for a year. Allow about eleven minutes for changes to pass through these layers.',
          'GitHub and social platforms can cache their own copies longer. Compare the metadata endpoint with the original PNG before debugging an embed. Download and upload a new static social preview separately.',
        ],
      },
      {
        id: 'security', heading: 'Protect a public instance',
        paragraphs: [
          'The API requests repository metadata only from api.github.com. It checks public visibility, rejects redirects and stops waiting after five seconds. Use the current repository name after a rename.',
          'Each instance combines identical requests. It admits up to eight distinct GitHub lookups and two simultaneous renders. These limits apply per process. Set rate limits at the edge to cap traffic across instances and watch for repeated 429 and 503 responses.',
        ],
      },
      {
        id: 'maintenance', heading: 'Maintain the renderer',
        paragraphs: [
          'The browser worker, Cloudflare Worker and build scripts share src/render.ts. Each initializes the same layout and rasterization modules once. Satori measures local fonts, Resvg rasterizes the SVG and the shared renderer writes PNG metadata. The inspector reads that PNG directly. Identical resolved inputs in the same runtime produce repeatable images. GitHub content can change independently.',
          'When updating the brand, compare the upstream publication renderer with src/render.ts. Rebuild static images, inspect the diff and compare WASM results in Chromium and workerd. Monitor upstream rate limits and configure provider traffic limits for public deployments.',
        ],
        code: 'bun run check\nbun test\nbun run assets\nbun run build',
        link: ['https://github.com/amansanoj/brand/blob/main/docs/src/lib/og.ts', 'View the upstream renderer'],
      },
    ],
  },
]
