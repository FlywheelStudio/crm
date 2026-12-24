import type { Metadata } from "next";
import type { SearchParams } from "nuqs/server";
import { OrganisationsPage } from "@/components/crm/organisations-page";

export const metadata: Metadata = {
	title: "Apps",
};

export default function AppsPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	return <OrganisationsPage kind="APP" searchParams={searchParams} />;
}
