import type { APIRoute } from "astro";
import { SITE_DESCRIPTION, SITE_ORIGIN } from "../seo-constants";
import { DOC_SECTIONS, getOrderedPages } from "../source";

export const prerender = true;

export const GET: APIRoute = () => {
  const pages = getOrderedPages();
  const lines: string[] = [
    "# Asset Studio",
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "## Canonical machine-readable files",
    `- [Full documentation corpus](${SITE_ORIGIN}/llms-full.txt): Complete documentation in navigation order with expanded parameter tables`,
    `- [OpenAPI contract](${SITE_ORIGIN}/api/openapi.json): Machine-readable API specification for publication image, application icon, metadata and discovery routes`,
    `- [Static search index](${SITE_ORIGIN}/api/search.json): Pre-built search index`,
    "- [Canonical brand tokens JSON](https://brand.amansanoj.com/tokens.json): Authoritative @amansanoj/brand color, typography and layout tokens",
    "- [Canonical brand CSS variables](https://brand.amansanoj.com/globals.css): :root and .dark OKLCH custom properties",
    "",
    "## Sections and pages",
  ];

  for (const sec of DOC_SECTIONS) {
    const allowed = new Set<string>(sec.pages);
    const secPages = pages.filter((p) => allowed.has(p.slugs.join("/")));
    if (secPages.length === 0) continue;
    lines.push(`- [${sec.title}](${SITE_ORIGIN}/${sec.slug}/llms-full.txt): Complete ${sec.title} section`);
    for (const p of secPages) {
      const slugPart = p.slugs.length > 0 ? p.slugs.join("/") : "index";
      const desc = p.data.description ? `: ${p.data.description}` : "";
      lines.push(`  - [${p.data.title}](${SITE_ORIGIN}/${slugPart}.md)${desc}`);
    }
  }

  return new Response(lines.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
