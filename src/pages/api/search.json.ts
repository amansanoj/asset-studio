import type { APIRoute } from "astro";
import { createFromSource } from "fumadocs-core/search/server";
import { source } from "../../source";

export const prerender = true;

const SELF_CLOSING_COMPONENT = /^<(?:ImageParameters|ConstructionSpecimen|Publications|ImageActions)\b[^>]*\/>$/;
const CARD_TAG = /^<Card\b([^>]*)\/>$/;
const WRAPPER_TAG = /^<\/?(?:Cards|Steps|Step|Tabs|Tab|Callout)\b[^>]*>$/;

function extractAttr(attrs: string, name: string): string {
  const match = attrs.match(new RegExp(`${name}="([^"]*)"`));
  return match?.[1]?.trim() ?? "";
}

function cleanContentItem(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (SELF_CLOSING_COMPONENT.test(text) || WRAPPER_TAG.test(text)) return null;
  const cardMatch = text.match(CARD_TAG);
  if (cardMatch) {
    const attrs = cardMatch[1] ?? "";
    const title = extractAttr(attrs, "title");
    const description = extractAttr(attrs, "description");
    if (!title && !description) return null;
    return description ? `${title}: ${description}` : title;
  }
  return raw;
}

const server = createFromSource(source, {
  language: "english",
  async buildIndex(page) {
    const raw =
      typeof page.data.structuredData === "function"
        ? await page.data.structuredData()
        : page.data.structuredData;
    const contents = raw.contents.flatMap((item) => {
      const cleaned = cleanContentItem(item.content);
      return cleaned === null ? [] : [{ ...item, content: cleaned }];
    });
    return {
      title: page.data.title,
      description: page.data.description,
      url: page.url,
      id: page.url,
      structuredData: {
        ...raw,
        contents,
      },
    };
  },
});

export const GET: APIRoute = () => server.staticGET();
