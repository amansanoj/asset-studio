import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { BracketsCurlyIcon } from "@phosphor-icons/react";
import { BrandLogo } from "./components/BrandLogo";
import { GitHubIcon } from "./components/GitHubIcon";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="inline-flex items-center gap-2 font-display font-semibold tracking-tight text-fd-foreground">
          <BrandLogo className="h-3.5 w-auto text-fd-primary" />
          <span className="truncate">Repo OG Generator</span>
        </span>
      ),
      url: "/",
    },
    links: [
      {
        type: "icon",
        label: "GitHub",
        text: "GitHub",
        icon: <GitHubIcon />,
        url: "https://github.com/amansanoj/repo-og-generator",
        external: true,
      },
      {
        type: "icon",
        label: "OpenAPI contract",
        text: "openapi.json",
        icon: <BracketsCurlyIcon size={16} weight="regular" />,
        url: "/api/openapi.json",
        external: true,
      },
    ],
  };
}
