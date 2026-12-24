export type Split<T> = {
	/** What will be written. */
	write: Partial<T>;
	/** What was left alone because the record already says something else. */
	kept: { field: string; current: unknown; offered: unknown }[];
};

/**
 * Claude keeping a record up to date must not be how a rep's own typing is
 * lost. So a tool fills blanks by default, and says exactly what it refused to
 * replace — which is a thing a person can then be asked about.
 */
export function fillBlanks<T extends Record<string, unknown>>(
	current: Record<string, unknown>,
	offered: T,
	overwrite: boolean,
): Split<T> {
	const write: Partial<T> = {};
	const kept: Split<T>["kept"] = [];

	for (const [field, value] of Object.entries(offered)) {
		if (value === undefined) continue;

		const now = current[field] ?? null;
		if (now === value) continue;

		if (now === null || now === "" || now === "NONE" || overwrite) {
			(write as Record<string, unknown>)[field] = value;
		} else {
			kept.push({ field, current: now, offered: value });
		}
	}

	return { write, kept };
}
