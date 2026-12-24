import type { CompanyKind } from "@crm/db/enums";
import type { SearchParams } from "nuqs/server";
import { FillBlanks } from "@/components/crm/fill-blanks";
import { ListSearch } from "@/components/data-table/list-search";
import {
	PageShell,
	PageShellActions,
	PageShellContent,
	PageShellDescription,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { CreateOrganisationSheet } from "./create-organisation-sheet";
import { KIND } from "./organisations";
import { organisationsSearchParams } from "./organisations-search-params";
import { OrganisationsTable } from "./organisations-table";

/**
 * Companies, apps and partners are one list with a different kind pinned, so
 * they are one page too.
 */
export async function OrganisationsPage({
	kind,
	searchParams,
}: {
	kind: CompanyKind;
	searchParams: Promise<SearchParams>;
}) {
	await requireSession();

	const values = await organisationsSearchParams[kind].load(searchParams);

	const trpc = getServerTrpc();
	const queryClient = getServerQueryClient();
	await queryClient.prefetchQuery(
		trpc.companies.list.queryOptions({
			...organisationsSearchParams[kind].toInput(values),
			kind,
		}),
	);
	void queryClient.prefetchQuery(trpc.users.list.queryOptions());

	const copy = KIND[kind];

	return (
		<PageShell className="min-h-0">
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>{copy.title}</PageShellTitle>
					<PageShellDescription>{copy.description}</PageShellDescription>
				</PageShellHeading>
				<PageShellActions>
					<ListSearch placeholder={copy.search} />
					<FillBlanks
						kind={kind}
						jobs={
							kind === "APP"
								? ["app-info", "find-people", "contact-details"]
								: ["company-info", "find-people", "contact-details"]
						}
					/>
					<CreateOrganisationSheet kind={kind} />
				</PageShellActions>
			</PageShellHeader>

			<PageShellContent className="min-h-0">
				<HydrateClient>
					<OrganisationsTable kind={kind} />
				</HydrateClient>
			</PageShellContent>
		</PageShell>
	);
}
