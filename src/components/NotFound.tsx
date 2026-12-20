import { primaryAction } from "./controls";
import { ArrowLeftIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { type SerializedPageTree, useFumadocsLoader } from "fumadocs-core/source/client";
import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { DocsLayout } from "fumadocs-ui/layouts/spacious";
import { DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/spacious/page";
import { baseOptions } from "../layout.shared";
import { Provider, type ProviderProps } from "./Provider";

function RecoveryActions() {
  const { setOpenSearch } = useSearchContext();

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <a
        href="/"
        className={`${primaryAction} min-h-11 gap-2 px-4`}
      >
        <ArrowLeftIcon size={18} aria-hidden="true" />
        Back to overview
      </a>
      <button
        type="button"
        onClick={() => setOpenSearch(true)}
        className={buttonVariants({ variant: "outline", className: "min-h-11 gap-2 px-4" })}
      >
        <MagnifyingGlassIcon size={18} aria-hidden="true" />
        Search documentation
      </button>
    </div>
  );
}

export function NotFound({ tree, ...props }: ProviderProps & { tree: SerializedPageTree }) {
  const data = useFumadocsLoader({ tree });

  return (
    <Provider {...props}>
      <DocsLayout {...baseOptions()} tree={data.tree}>
        <DocsPage
          breadcrumb={{ enabled: false }}
          footer={{ enabled: false }}
          tableOfContent={{ enabled: false }}
          tableOfContentPopover={{ enabled: false }}
        >
          <div className="max-w-2xl">
            <div className="space-y-1.5">
              <DocsTitle>Page not found</DocsTitle>
              <DocsDescription className="mb-0">
                The page you're looking for may have moved or no longer exists.
              </DocsDescription>
            </div>
            <div className="pt-5">
              <RecoveryActions />
            </div>
          </div>
        </DocsPage>
      </DocsLayout>
    </Provider>
  );
}
