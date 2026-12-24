import {
	getProfile,
	linkedinEnabled,
	type Profile,
	profilePhotoUrl,
	slugFromProfileUrl,
} from "./linkdapi";
import { record, type TregSubject, text, treg, tregEnabled } from "./treg";

export type ProfileOutcome =
	| { ok: true; data: Profile }
	| { ok: false; missing: true }
	| { ok: false; missing: false; reason: string };

export function profilesEnabled(): boolean {
	return tregEnabled() || linkedinEnabled();
}

/**
 * A LinkedIn profile by its handle, from treg first and LinkDAPI behind it.
 *
 * A profile with no employer on it is not good enough to stop at: every check
 * that decides whether this is the right person needs one.
 */
export async function readProfile(
	slug: string,
	about?: TregSubject,
): Promise<ProfileOutcome> {
	let first: ProfileOutcome | null = null;

	if (tregEnabled()) {
		const result = await treg(
			"treg.linkedin.user.profile",
			{ linkedin_handle: slug },
			{ about },
		);
		first = result.ok
			? toProfile(slug, result.output)
			: result.missing
				? { ok: false, missing: true }
				: { ok: false, missing: false, reason: result.reason };

		if (first.ok && first.data.positions.length > 0) return first;
	}

	if (!linkedinEnabled()) {
		return (
			first ?? {
				ok: false,
				missing: false,
				reason: "No LinkedIn source is configured.",
			}
		);
	}

	const second = await getProfile(slug);
	return second.ok || !first?.ok ? second : first;
}

export function toProfile(
	slug: string,
	output: Record<string, unknown>,
): ProfileOutcome {
	const fullName = text(output, "full_name", "fullName", "name");
	if (!fullName) return { ok: false, missing: true };

	return {
		ok: true,
		data: {
			slug,
			profileUrl: `https://www.linkedin.com/in/${slug}`,
			fullName,
			firstName: text(output, "first_name", "firstName"),
			lastName: text(output, "last_name", "lastName"),
			headline: text(output, "headline", "title", "job_title"),
			location: text(output, "location", "location_name"),
			urn: text(output, "urn"),
			followerCount: null,
			connectionsCount: null,
			photoUrl: profilePhotoUrl(unsnake(output)),
			positions: currentPositions(output),
		},
	};
}

/**
 * Only jobs they hold now. A past employer that matches is the most convincing
 * way there is to attach somebody to a company they have left.
 */
function currentPositions(
	output: Record<string, unknown>,
): Profile["positions"] {
	const names = new Set<string>();

	const direct = text(
		output,
		"company_name",
		"current_company",
		"current_company_name",
		"company",
	);
	if (direct) names.add(direct);

	for (const key of ["current_positions", "positions", "experience"]) {
		const rows = output[key];
		if (!Array.isArray(rows)) continue;

		for (const row of rows.map(record)) {
			const current =
				key === "current_positions" ||
				row.is_current === true ||
				row.current === true;
			const name = text(row, "company_name", "company", "organization", "name");
			if (current && name) names.add(name);
		}
	}

	return [...names].map((name) => ({ name, url: null }));
}

function unsnake(output: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(output).map(([key, value]) => [
			key.replaceAll("_", ""),
			value,
		]),
	);
}

export type FoundPerson = {
	name: string | null;
	title: string | null;
	employer: string | null;
	linkedinUrl: string | null;
	summary: string | null;
};

export function toFoundPeople(output: Record<string, unknown>): FoundPerson[] {
	const rows = Array.isArray(output.people) ? output.people.map(record) : [];

	return rows
		.map((row) => {
			const url = text(row, "linkedin_url", "linkedinUrl", "profile_url");
			const slug =
				slugFromProfileUrl(url) ?? text(row, "linkedin_handle", "handle");
			return {
				name: text(row, "full_name", "name"),
				title: text(row, "title", "job_title", "headline"),
				employer: text(row, "company_name", "company", "current_company"),
				linkedinUrl: slug ? `https://www.linkedin.com/in/${slug}` : null,
				summary: text(row, "summary")?.slice(0, 300) ?? null,
			};
		})
		.filter((person) => person.name || person.linkedinUrl);
}
