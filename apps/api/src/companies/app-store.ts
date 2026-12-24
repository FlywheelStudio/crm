/**
 * The numeric id out of an App Store link, or a bare id.
 *
 * The id and not the URL is what identifies an app: the same listing has a
 * different URL per storefront, and the slug in it changes on a rename.
 */
export function appStoreIdFrom(
	input: string | null | undefined,
): string | null {
	const raw = input?.trim();
	if (!raw) return null;
	if (/^\d{6,12}$/.test(raw)) return raw;

	try {
		const url = new URL(raw);
		if (
			url.hostname !== "apps.apple.com" &&
			url.hostname !== "itunes.apple.com"
		)
			return null;
		return url.pathname.match(/\/id(\d{6,12})(?:\/|$)/)?.[1] ?? null;
	} catch {
		return null;
	}
}

export function appStoreUrlFor(id: string): string {
	return `https://apps.apple.com/app/id${id}`;
}

/** Names compared the way a person would: case, spacing and punctuation aside. */
export function sameNameKey(name: string): string {
	return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}
