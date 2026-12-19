import type { APIRoute } from "astro";
import { createFromSource } from "fumadocs-core/search/server";
import { source } from "../../source";

export const prerender = true;

const server = createFromSource(source, {
  language: "english",
});

export const GET: APIRoute = () => server.staticGET();
