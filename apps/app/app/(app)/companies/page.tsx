import type { Metadata } from "next";
import type { SearchParams } from "nuqs/server";
import { OrganisationsPage } from "@/components/crm/organisations-page";

export const metadata: Metadata = {
	title: "Companies",
};

export default function CompaniesPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	return <OrganisationsPage kind="COMPANY" searchParams={searchParams} />;
}
