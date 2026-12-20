import type { APIRoute } from "astro";
import { SITE_ORIGIN } from "../seo-constants";
import { getOrderedPages } from "../source";

export const prerender = true;

export const GET: APIRoute = () => {
  const pages = getOrderedPages();
  const lines: string[] = [
    "# Repo OG Generator",
    "",
    "> Publication images for GitHub repositories and projects in the Aman Sanoj ecosystem. Built on @amansanoj/brand.",
    "",
    "## Canonical machine-readable files",
    `- [Full documentation corpus](${SITE_ORIGIN}/llms-full.txt): Complete documentation in navigation order with expanded parameter tables`,
    `- [OpenAPI contract](${SITE_ORIGIN}/api/openapi.json): Machine-readable API specification for image, metadata and discovery routes`,
    `- [Static search index](${SITE_ORIGIN}/api/search.json): Pre-built search index`,
    "- [Canonical brand tokens JSON](https://brand.amansanoj.com/tokens.json): Authoritative @amansanoj/brand color, typography and layout tokens",
    "- [Canonical brand CSS variables](https://brand.amansanoj.com/globals.css): :root and .dark OKLCH custom properties",
    "",
    "## Documentation pages",
  ];

  for (const page of pages) {
    const slugPart = page.slugs.length > 0 ? page.slugs.join("/") : "index";
    const desc = page.data.description ? `: ${page.data.description}` : "";
    lines.push(`- [${page.data.title}](${SITE_ORIGIN}/${slugPart}.md)${desc}`);
  }

  return new Response(lines.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
