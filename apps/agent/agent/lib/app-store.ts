const HOST = "https://itunes.apple.com";
const TIMEOUT_MS = 15_000;

/**
 * Apple's own lookup, which is free and needs no key. It says everything about
 * a listing except what the app earns, which nobody publishes.
 */
export type Listing = {
	appStoreId: string;
	name: string;
	url: string;
	developer: string | null;
	seller: string | null;
	website: string | null;
	category: string | null;
	price: string | null;
	version: string | null;
	rating: number | null;
	ratingCount: number | null;
	releasedAt: Date | null;
	updatedAt: Date | null;
	iconUrl: string | null;
	description: string | null;
};

type Outcome =
	| { ok: true; listings: Listing[] }
	| { ok: false; reason: string };

export function searchListings(name: string): Promise<Outcome> {
	return read("/search", {
		term: name,
		entity: "software",
		country: "us",
		limit: "25",
	});
}

export function lookupListing(appStoreId: string): Promise<Outcome> {
	return read("/lookup", { id: appStoreId, country: "us" });
}

async function read(
	path: string,
	params: Record<string, string>,
): Promise<Outcome> {
	const url = new URL(path, HOST);
	for (const [name, value] of Object.entries(params)) {
		url.searchParams.set(name, value);
	}

	try {
		const response = await fetch(url, {
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) {
			return {
				ok: false,
				reason: `The App Store answered ${response.status}.`,
			};
		}
		const body = (await response.json()) as { results?: unknown[] };
		return {
			ok: true,
			listings: (body.results ?? []).flatMap((row) => {
				const listing = toListing(row);
				return listing ? [listing] : [];
			}),
		};
	} catch {
		return { ok: false, reason: "The App Store did not answer." };
	}
}

export function toListing(raw: unknown): Listing | null {
	const row = (raw ?? {}) as Record<string, unknown>;
	const name = str(row.trackName);
	const url = str(row.trackViewUrl);
	if (typeof row.trackId !== "number" || !name || !url) return null;

	return {
		appStoreId: String(row.trackId),
		name,
		url: url.split("?")[0] as string,
		developer: str(row.artistName),
		seller: str(row.sellerName),
		website: str(row.sellerUrl),
		category: str(row.primaryGenreName),
		price: str(row.formattedPrice),
		version: str(row.version),
		rating: num(row.averageUserRating),
		ratingCount: num(row.userRatingCount),
		releasedAt: date(row.releaseDate),
		updatedAt: date(row.currentVersionReleaseDate),
		iconUrl: str(row.artworkUrl512) ?? str(row.artworkUrl100),
		description: str(row.description),
	};
}

export type Match =
	| { listing: Listing }
	| { listing: null; candidates: Listing[] };

/**
 * The listing this name means, if there is exactly one it can mean.
 *
 * A one-word name never qualifies on its own, however exact: the same word
 * is the title of a decade-old app and the name on a list of this year's
 * launches, and only a person can say which was meant. That holds for the
 * listing's name too: "Quiet Hours" is not proof of an app called "QuietHours".
 */
export function matchListing(name: string, listings: Listing[]): Match {
	const wanted = titleKey(name);
	const exact = listings.filter((listing) => titleKey(listing.name) === wanted);
	const [only] = exact;

	if (only && exact.length === 1 && words(name) > 1 && words(only.name) > 1) {
		return { listing: only };
	}

	const brand = titleKey(brandOf(name));
	const related = listings.filter(
		(listing) =>
			!exact.includes(listing) &&
			(titleKey(brandOf(listing.name)) === brand ||
				(brand.length > 3 && titleKey(listing.name).startsWith(brand))),
	);

	return { listing: null, candidates: [...exact, ...related].slice(0, 5) };
}

function brandOf(title: string): string {
	return title.split(/\s[-–—|]\s|[:(]|\s–/)[0] ?? title;
}

export function titleKey(title: string): string {
	return title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function words(title: string): number {
	return title.split(/[^\p{L}\p{N}]+/u).filter(Boolean).length;
}

/**
 * Sites where a page belongs to whoever made it and the domain does not. Filing
 * mail by one of these would put every developer who uses it under one app.
 */
const SHARED_HOSTS = [
	"apple.com",
	"bio.link",
	"blogspot.com",
	"canva.site",
	"carrd.co",
	"discord.com",
	"discord.gg",
	"facebook.com",
	"firebaseapp.com",
	"framer.website",
	"framer.app",
	"github.com",
	"github.io",
	"gitlab.io",
	"google.com",
	"instagram.com",
	"linkedin.com",
	"linktr.ee",
	"medium.com",
	"netlify.app",
	"notion.site",
	"notion.so",
	"pages.dev",
	"reddit.com",
	"squarespace.com",
	"substack.com",
	"t.me",
	"telegra.ph",
	"tiktok.com",
	"tumblr.com",
	"twitter.com",
	"vercel.app",
	"web.app",
	"webflow.io",
	"weebly.com",
	"wixsite.com",
	"wordpress.com",
	"x.com",
	"youtube.com",
];

/** The company's own domain out of a listing's website, or null if it has none. */
export function ownDomain(website: string | null): string | null {
	if (!website) return null;

	let host: string;
	try {
		const url = new URL(website);
		if (url.protocol !== "https:" && url.protocol !== "http:") return null;
		host = url.hostname.toLowerCase().replace(/^www\./, "");
	} catch {
		return null;
	}

	if (
		SHARED_HOSTS.some(
			(shared) => host === shared || host.endsWith(`.${shared}`),
		)
	) {
		return null;
	}

	const labels = host.split(".");
	const wholeDomain =
		labels.length === 2 ||
		(labels.length === 3 &&
			(labels[2] ?? "").length === 2 &&
			/^(co|com|net|org)$/.test(labels[1] ?? ""));

	// A subdomain might be the company's own, and might be a host we have not
	// heard of. The website is kept either way; only the domain has to be sure.
	return wholeDomain && /^[a-z0-9.-]+$/.test(host) ? host : null;
}

function str(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

function num(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function date(value: unknown): Date | null {
	const raw = str(value);
	if (!raw) return null;
	const parsed = new Date(raw);
	return Number.isNaN(parsed.getTime()) ? null : parsed;
}
