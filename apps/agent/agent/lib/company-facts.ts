import type { Prisma } from "@crm/db";
import { record, text, treg } from "./treg";

type Blank = {
	name: string;
	domain: string | null;
	description: string | null;
	industry: string | null;
	city: string | null;
	country: string | null;
	countryCode: string | null;
	phone: string | null;
	linkedinUrl: string | null;
	twitterUrl: string | null;
};

/**
 * What treg knows about a company, for the fields still empty on ours.
 *
 * Text only. The pictures come from Context.dev, which knows which of a brand's
 * marks belongs on a light background and which on a dark one.
 */
export async function companyFacts(
	companyId: string,
	company: Blank,
): Promise<
	| { ok: true; update: Prisma.CompanyUpdateInput }
	| { ok: false; reason: string }
> {
	const result = await treg(
		"treg.companies.enrich",
		company.domain ? { domain: company.domain } : { name: company.name },
		{ about: { companyId } },
	);
	if (!result.ok) return { ok: false, reason: result.reason };

	return { ok: true, update: toCompanyUpdate(result.output, company) };
}

export function toCompanyUpdate(
	output: Record<string, unknown>,
	company: Blank,
): Prisma.CompanyUpdateInput {
	const place = {
		...record(output.headquarters),
		...record(output.location),
		...record(output.address),
	};
	const code = text(output, "country_code") ?? text(place, "country_code");

	const offered: Partial<Record<keyof Blank, string | null>> = {
		description: text(output, "description", "summary", "tagline"),
		industry: text(output, "industry"),
		city: text(output, "city") ?? text(place, "city"),
		country:
			text(output, "country", "country_name") ??
			text(place, "country", "country_name"),
		countryCode: code?.length === 2 ? code.toUpperCase() : null,
		phone: text(output, "phone", "phone_number"),
		linkedinUrl: link(text(output, "linkedin_url"), "linkedin.com"),
		twitterUrl:
			link(text(output, "twitter_url", "x_url"), "twitter.com") ??
			link(text(output, "twitter_url", "x_url"), "x.com"),
	};

	return Object.fromEntries(
		Object.entries(offered).filter(
			([field, value]) => value && company[field as keyof Blank] === null,
		),
	);
}

function link(raw: string | null, site: string): string | null {
	if (!raw) return null;
	try {
		const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
		const host = url.hostname.toLowerCase();
		return host === site || host.endsWith(`.${site}`)
			? `https://${host}${url.pathname}`
			: null;
	} catch {
		return null;
	}
}
