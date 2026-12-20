import {
  DEFAULT_OG_IMAGE_PATH,
  LLMS_INDEX_URL,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SITE_AUTHOR,
  SITE_BASE,
  SITE_BRAND,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_ORIGIN,
  SITE_URL,
} from "./seo-constants";

export {
  DEFAULT_OG_IMAGE_PATH,
  LLMS_INDEX_URL,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SITE_AUTHOR,
  SITE_BASE,
  SITE_BRAND,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_ORIGIN,
  SITE_URL,
};

const DOC_SECTIONS = [
  ...["quickstart", "playground"].map((slug) => ({ slug, title: "Getting started" })),
  ...["usage", "formats"].map((slug) => ({ slug, title: "Guides" })),
  ...["api-reference", "design", "self-hosting"].map((slug) => ({ slug, title: "Reference" })),
];

/** Homepage artwork represents the entire product, not just the page title. */
export const HOME_METADATA = {
  ogImageTitle: "Repo OG Generator",
  ogImageSubtitle: undefined as string | undefined,
} as const;

const SECTION_TITLE_MAP = new Map<string, string>(
  DOC_SECTIONS.map((s) => [s.slug, s.title]),
);

export interface PageSeoInput {
  title: string;
  description?: string;
  slugs: string[];
  canonicalPath: string;
  markdownPath?: string;
  ogImagePath?: string;
  lastModified?: string;
}

export interface PageSeo {
  isHome: boolean;
  searchTitle: string;
  socialTitle: string;
  description: string;
  siteName: string;
  author: string;
  canonicalUrl: string;
  ogImageUrl: string;
  ogImageAlt: string;
  ogType: "website" | "article";
  markdownUrl?: string;
  section?: string;
  lastModified?: string;
  structuredData: Record<string, unknown>;
}

export function resolveSectionTitle(slugs: string[]): string | undefined {
  if (slugs.length === 0) return "Getting started";
  return SECTION_TITLE_MAP.get(slugs[0]!);
}

export function buildPageSeo(input: PageSeoInput): PageSeo {
  const isHome = input.slugs.length === 0;
  const section = resolveSectionTitle(input.slugs);
  const canonicalUrl = new URL(
    input.canonicalPath.endsWith("/") ? input.canonicalPath : `${input.canonicalPath}/`,
    SITE_ORIGIN,
  ).toString();
  const ogImagePath =
    input.ogImagePath ??
    (isHome ? DEFAULT_OG_IMAGE_PATH : `${SITE_BASE}/og-docs-${input.slugs.join("/")}.png`);
  const ogImageUrl = new URL(ogImagePath, SITE_ORIGIN).toString();
  const description = input.description?.trim() || SITE_DESCRIPTION;
  const searchTitle = `${input.title} | ${SITE_BRAND}`;
  const socialTitle = input.title;
  const ogImageAlt = isHome
    ? `${HOME_METADATA.ogImageTitle}, ${SITE_NAME}`
    : `${input.title}, ${SITE_BRAND}`;
  const markdownUrl = input.markdownPath
    ? new URL(input.markdownPath, SITE_ORIGIN).toString()
    : undefined;

  const websiteEntity = {
    "@type": "WebSite",
    "@id": `${SITE_URL}#website`,
    name: SITE_BRAND,
    alternateName: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    inLanguage: "en",
    author: {
      "@type": "Person",
      name: SITE_AUTHOR,
      url: "https://amansanoj.com",
    },
  };

  const graph: Record<string, unknown>[] = [websiteEntity];

  if (isHome) {
    graph.push({
      "@type": "WebPage",
      "@id": `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: searchTitle,
      description,
      isPartOf: { "@id": `${SITE_URL}#website` },
      primaryImageOfPage: {
        "@type": "ImageObject",
        url: ogImageUrl,
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
      },
      inLanguage: "en",
    });
  } else {
    const article: Record<string, unknown> = {
      "@type": "TechArticle",
      "@id": `${canonicalUrl}#article`,
      headline: input.title,
      name: searchTitle,
      description,
      url: canonicalUrl,
      isPartOf: { "@id": `${SITE_URL}#website` },
      image: {
        "@type": "ImageObject",
        url: ogImageUrl,
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
      },
      author: {
        "@type": "Person",
        name: SITE_AUTHOR,
        url: "https://amansanoj.com",
      },
      inLanguage: "en",
    };
    if (section) article.articleSection = section;
    if (input.lastModified) article.dateModified = input.lastModified;
    graph.push(article);

    graph.push({
      "@type": "BreadcrumbList",
      "@id": `${canonicalUrl}#breadcrumb`,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: SITE_BRAND,
          item: SITE_URL,
        },
        {
          "@type": "ListItem",
          position: 2,
          name: input.title,
          item: canonicalUrl,
        },
      ],
    });
  }

  return {
    isHome,
    searchTitle,
    socialTitle,
    description,
    siteName: SITE_NAME,
    author: SITE_AUTHOR,
    canonicalUrl,
    ogImageUrl,
    ogImageAlt,
    ogType: isHome ? "website" : "article",
    markdownUrl,
    section,
    lastModified: input.lastModified,
    structuredData: {
      "@context": "https://schema.org",
      "@graph": graph,
    },
  };
}
