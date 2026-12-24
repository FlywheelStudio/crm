import type { CompanyKind } from "@crm/db/enums";
import { createListSearchParams } from "@/components/data-table/list-search-params";

const searchParamsFor = (defaultSort: string) =>
	createListSearchParams({
		defaultSort,
		defaultDir: "desc",
		facetIds: [
			"owner",
			"industry",
			"enrichment",
			"relationship",
			"category",
		] as const,
	});

const newestFirst = searchParamsFor("createdAt");

export const organisationsSearchParams: Record<
	CompanyKind,
	typeof newestFirst
> = {
	COMPANY: newestFirst,
	APP: searchParamsFor("revenue"),
	PARTNER: newestFirst,
};
