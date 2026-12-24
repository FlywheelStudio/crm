import { db } from "@crm/db";
import {
	MICRO_PER_CENT,
	readTregDailyCapCents,
	startOfUtcDay,
	TREG,
} from "@crm/db/settings";

const HOST = "https://treg.to";
const TIMEOUT_MS = 60_000;

/** Any constant works, as long as every process that spends uses the same one. */
const SPEND_LOCK = 7_308_001;

/**
 * The most a single call may cost, in millionths of a dollar. treg enforces it
 * upstream; reserving it here first is what makes the daily cap a cap rather
 * than a number we notice having gone past.
 */
const CEILING = {
	"treg.people.search": 100_000,
	"treg.people.email.find": 20_000,
	"treg.people.email.verify": 10_000,
	"treg.linkedin.user.profile": 20_000,
	"treg.companies.enrich": 20_000,
} as const;

export type TregEndpoint = keyof typeof CEILING;

export type TregResult =
	| {
			ok: true;
			output: Record<string, unknown>;
			meta: Record<string, unknown>;
			costMicro: number;
	  }
	| { ok: false; missing: boolean; reason: string };

export type TregSubject = {
	contactId?: string | null;
	companyId?: string | null;
};

export function tregEnabled(): boolean {
	return Boolean(process.env.TREG_TOKEN?.trim());
}

/**
 * One paid lookup.
 *
 * Every failure here is an answer rather than something to try again: treg has
 * already been round its own providers, and asking a second time is billed a
 * second time. `idempotencyKey` covers the one case we cannot avoid, a task
 * that died part-way and was leased again.
 */
export async function treg(
	endpoint: TregEndpoint,
	body: Record<string, unknown>,
	options: { about?: TregSubject; idempotencyKey?: string } = {},
): Promise<TregResult> {
	const token = process.env.TREG_TOKEN?.trim();
	if (!token) return refused("No TREG_TOKEN.");

	const ceiling = CEILING[endpoint];
	const reserved = await reserve(endpoint, ceiling, options.about ?? {});
	if (!reserved) {
		return refused(
			"Today's budget for paid lookups is spent. It resets at midnight UTC, and a person can raise it in Settings.",
		);
	}

	let response: Response;
	try {
		response = await fetch(`${HOST}/call/${endpoint}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-treg-token": token,
				"x-treg-meta": "feature=crm-research",
				"x-treg-route-max-cost": (ceiling / 1_000_000).toFixed(4),
				...(options.idempotencyKey
					? { "idempotency-key": options.idempotencyKey }
					: {}),
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
	} catch {
		// It may have run and been billed. The reservation stands, because the
		// alternative is a cap that a slow afternoon spends twice.
		return refused("The lookup did not answer in time.");
	}

	const cost = costOf(response);

	if (response.status === 202) {
		return refused("The lookup is still running and has no answer yet.");
	}

	if (!response.ok) {
		await settle(reserved, response, cost ?? 0);
		return refused(failure(response.status), response.status === 404);
	}

	await settle(reserved, response, cost ?? ceiling);

	const payload = record(await response.json().catch(() => null));
	const output = record(payload.output);

	if (
		response.headers.get("x-treg-result-state") === "empty" ||
		Object.keys(output).length === 0
	) {
		return refused("Nothing found.", true);
	}

	return {
		ok: true,
		output,
		meta: record(payload._treg),
		costMicro: cost ?? ceiling,
	};
}

/**
 * Takes the ceiling out of today's allowance before the call is made. The lock
 * is what stops five tasks in one batch from each reading the same total and
 * each deciding there is room.
 */
async function reserve(
	endpoint: string,
	ceiling: number,
	about: TregSubject,
): Promise<string | null> {
	const cap = (await readTregDailyCapCents(db)) * MICRO_PER_CENT;

	return db.$transaction(async (tx) => {
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SPEND_LOCK})`;

		const today = await tx.vendorSpend.aggregate({
			where: { vendor: TREG, createdAt: { gte: startOfUtcDay() } },
			_sum: { costMicro: true },
		});
		if ((today._sum.costMicro ?? 0) + ceiling > cap) return null;

		const row = await tx.vendorSpend.create({
			data: {
				vendor: TREG,
				endpoint,
				costMicro: ceiling,
				contactId: about.contactId ?? null,
				companyId: about.companyId ?? null,
			},
			select: { id: true },
		});
		return row.id;
	});
}

async function settle(
	id: string,
	response: Response,
	costMicro: number,
): Promise<void> {
	await db.vendorSpend.update({
		where: { id },
		data: {
			costMicro,
			settled: true,
			callId: response.headers.get("x-treg-call-id"),
		},
	});
}

function costOf(response: Response): number | null {
	const raw = response.headers.get("x-treg-cost-micro");
	if (raw === null || raw.trim() === "") return null;
	const value = Number(raw);
	return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
}

/** Our words, never treg's: its error bodies describe the account, not the person. */
function failure(status: number): string {
	switch (status) {
		case 401:
		case 403:
			return "treg did not accept TREG_TOKEN.";
		case 402:
			return "The treg account is out of credit.";
		case 404:
			return "Nothing found.";
		case 422:
			return "There was not enough to look them up with.";
		case 429:
			return "treg is rate limiting us.";
		case 451:
			return "This person has asked not to be looked up. Do not look for them anywhere else.";
		default:
			return `The lookup failed (${status}).`;
	}
}

function refused(reason: string, missing = false): TregResult {
	return { ok: false, missing, reason };
}

export function record(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

/**
 * The first of these keys that holds a usable string. Providers sit behind one
 * treg endpoint and do not all spell a field the same way, so a field is read
 * by every name it is known by and is simply absent otherwise.
 */
export function text(
	source: Record<string, unknown>,
	...keys: string[]
): string | null {
	for (const key of keys) {
		const value = source[key];
		if (typeof value === "string" && value.trim()) return value.trim();

		const nested = record(value);
		for (const inner of ["name", "value", "text", "full"]) {
			const found = nested[inner];
			if (typeof found === "string" && found.trim()) return found.trim();
		}
	}
	return null;
}
