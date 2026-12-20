import type { ReactNode } from "react";
import { RootProvider } from "fumadocs-ui/provider/astro";
import SearchDialog from "./Search";

export interface ProviderProps {
  pathname: string;
  params: Record<string, string | undefined>;
  children?: ReactNode;
}

export function Provider({ pathname, params, children }: ProviderProps) {
  return (
    <RootProvider
      pathname={pathname}
      params={params}
      navigate={(url) => location.assign(url)}
      search={{ SearchDialog }}
    >
      {children}
    </RootProvider>
  );
}
