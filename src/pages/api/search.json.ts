import type { APIRoute } from "astro";
import { createFromSource } from "fumadocs-core/search/server";
import { source } from "../../source";

export const prerender = true;

const COMPONENT_TAG_PATTERN = /^<(?:ImageParameters)\b[^>]*\/>$/;

const server = createFromSource(source, {
  language: "english",
  async buildIndex(page) {
    const raw =
      typeof page.data.structuredData === "function"
        ? await page.data.structuredData()
        : page.data.structuredData;
    return {
      title: page.data.title,
      description: page.data.description,
      url: page.url,
      id: page.url,
      structuredData: {
        ...raw,
        contents: raw.contents.filter(
          (item) => !COMPONENT_TAG_PATTERN.test(item.content.trim()),
        ),
      },
    };
  },
});

export const GET: APIRoute = () => server.staticGET();
