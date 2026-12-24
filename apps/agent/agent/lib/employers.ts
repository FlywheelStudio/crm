const LEGAL =
	/\b(inc|incorporated|llc|ltd|limited|gmbh|corp|corporation|co|company|oy|ab|bv|sas|srl|plc|pte|pty|fzco|fze)\b\.?/gi;

export type Organisation = {
	name: string;
	domain: string | null;
	developerName?: string | null;
};

/**
 * Whether an employer on somebody's profile is this organisation.
 *
 * Stricter than `looksLikeSameCompany`, which accepts either name containing
 * the other. That is right for choosing between candidates we already have
 * reason to believe in, and wrong here, where a yes creates a person: "Mise"
 * is inside "Promise Labs".
 */
export function isEmployer(employer: string, org: Organisation): boolean {
	const theirs = key(employer);
	if (!theirs) return false;

	return namesFor(org).some((name) => name === theirs);
}

function namesFor(org: Organisation): string[] {
	// "Larder - Meal Planner" is a listing's title. Nobody puts the second half
	// on their profile.
	const brand = org.name.split(/\s[-–—|]\s|:\s/)[0] ?? org.name;
	const stem = org.domain?.replace(/^www\./, "").split(".")[0] ?? "";

	return [
		...new Set([org.name, brand, org.developerName ?? "", stem].map(key)),
	].filter((name) => name.length > 1);
}

function key(value: string): string {
	return value
		.toLowerCase()
		.replace(LEGAL, " ")
		.replace(/[^\p{L}\p{N}]/gu, "");
}
