import { db, EnrichmentStatus, Prisma } from "@crm/db";
import {
	type Listing,
	lookupListing,
	matchListing,
	ownDomain,
	searchListings,
} from "./app-store";
import { mirrorBrandImages } from "./brand-images";

const DESCRIPTION_LIMIT = 400;

export type AppProfileResult = {
	status: EnrichmentStatus;
	outcome: string;
};

/**
 * Reads an app's store listing onto its record.
 *
 * There is no model in this: either exactly one listing carries this name or a
 * person has to choose, and both are arithmetic.
 */
export async function runAppProfile(
	companyId: string,
): Promise<AppProfileResult> {
	const company = await db.company.findUnique({
		where: { id: companyId },
		select: {
			name: true,
			kind: true,
			domain: true,
			website: true,
			description: true,
			iconUrl: true,
			app: { select: { appStoreId: true } },
		},
	});

	if (!company) return skipped("No such app.");
	if (company.kind !== "APP") return skipped("Not an app.");

	const known = company.app?.appStoreId ?? null;
	const found = known
		? await lookupListing(known)
		: await searchListings(company.name);

	if (!found.ok) {
		return { status: EnrichmentStatus.FAILED, outcome: found.reason };
	}

	if (known) {
		const [listing] = found.listings;
		return listing
			? apply(companyId, company, listing)
			: skipped("That listing is not on the US App Store any more.");
	}

	const match = matchListing(company.name, found.listings);
	if (match.listing) return apply(companyId, company, match.listing);

	const candidates = match.candidates.map((listing) => ({
		appStoreId: listing.appStoreId,
		name: listing.name,
		developer: listing.developer,
		url: listing.url,
	}));

	const pending = {
		checkedAt: new Date(),
		candidates: candidates.length > 0 ? candidates : Prisma.DbNull,
	};
	await db.appProfile.upsert({
		where: { companyId },
		create: { companyId, ...pending },
		update: pending,
	});

	return skipped(
		candidates.length > 0
			? `${candidates.length} App Store ${candidates.length === 1 ? "listing" : "listings"} could be this app. Pick one on the record.`
			: "No App Store listing carries this name. Add its link to the record if it has one.",
	);
}

async function apply(
	companyId: string,
	company: {
		domain: string | null;
		website: string | null;
		description: string | null;
		iconUrl: string | null;
	},
	listing: Listing,
): Promise<AppProfileResult> {
	const taken = await db.appProfile.findUnique({
		where: { appStoreId: listing.appStoreId },
		select: { companyId: true, company: { select: { name: true } } },
	});
	if (taken && taken.companyId !== companyId) {
		return skipped(
			`That listing is already ${taken.company.name}. This may be a duplicate.`,
		);
	}

	const profile = {
		appStoreId: listing.appStoreId,
		appStoreUrl: listing.url,
		developerName: listing.developer ?? listing.seller,
		category: listing.category,
		price: listing.price,
		version: listing.version,
		rating: listing.rating,
		ratingCount: listing.ratingCount,
		releasedAt: listing.releasedAt,
		updatedOnStoreAt: listing.updatedAt,
		candidates: Prisma.DbNull,
		checkedAt: new Date(),
	};

	const update: Prisma.CompanyUpdateInput = {};
	if (!company.description && listing.description) {
		update.description = opening(listing.description);
	}
	if (!company.iconUrl && listing.iconUrl) update.iconUrl = listing.iconUrl;
	if (!company.website && listing.website) update.website = listing.website;

	if (!company.domain) {
		// Two apps by one developer share a site, and a domain files mail under
		// exactly one record. The first keeps it.
		const domain = ownDomain(listing.website);
		const owner = domain
			? await db.company.findUnique({ where: { domain }, select: { id: true } })
			: null;
		if (domain && !owner) update.domain = domain;
	}

	const filled = Object.keys(update);
	await mirrorBrandImages(companyId, update);

	await db.$transaction([
		db.appProfile.upsert({
			where: { companyId },
			create: { companyId, ...profile },
			update: profile,
		}),
		db.company.update({ where: { id: companyId }, data: update }),
	]);

	return {
		status: EnrichmentStatus.COMPLETE,
		outcome: `Read its App Store listing: ${listing.name}${
			listing.developer ? `, by ${listing.developer}` : ""
		}.${filled.includes("domain") ? " Its website came with it." : ""}`,
	};
}

/** The first paragraph, cut at a word. The rest of a listing is feature bullets. */
function opening(description: string): string {
	const first = description
		.split(/\n\s*\n/)[0]
		?.replace(/\s+/g, " ")
		.trim();
	const whole = first || description.replace(/\s+/g, " ").trim();
	if (whole.length <= DESCRIPTION_LIMIT) return whole;
	return `${whole.slice(0, DESCRIPTION_LIMIT).replace(/\s+\S*$/, "")}…`;
}

function skipped(outcome: string): AppProfileResult {
	return { status: EnrichmentStatus.SKIPPED, outcome };
}
