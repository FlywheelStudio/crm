import type { Metadata } from "next";
import type { SearchParams } from "nuqs/server";
import { OrganisationsPage } from "@/components/crm/organisations-page";

export const metadata: Metadata = {
	title: "Partners",
};

export default function PartnersPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	return <OrganisationsPage kind="PARTNER" searchParams={searchParams} />;
}
