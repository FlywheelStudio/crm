import type { Db, Prisma } from "@crm/db";
import { Injectable, Logger } from "@nestjs/common";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { InjectDatabase } from "../database/database.constants";
import { appStoreIdFrom, appStoreUrlFor, sameNameKey } from "./app-store";
import type { ImportInput, ImportRow } from "./companies.contracts";
import { normalizeDomain } from "./domain";

export type ImportResult = {
	created: { id: string; name: string }[];
	updated: { id: string; name: string }[];
	unchanged: number;
	/** Matched a record that is already a different kind of organisation. */
	conflicts: { id: string; name: string }[];
};

/**
 * A list of apps, partners or companies from somewhere else.
 *
 * Safe to run twice. A row is matched on its App Store id, then its domain,
 * then its name within the same kind, and a match only ever has blanks filled.
 */
@Injectable()
export class CompanyImportService {
	private readonly logger = new Logger(CompanyImportService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly agent: AgentTriggerService,
	) {}

	async run(
		input: ImportInput,
		options: { ownerId?: string | null } = {},
	): Promise<ImportResult> {
		const result: ImportResult = {
			created: [],
			updated: [],
			unchanged: 0,
			conflicts: [],
		};

		const existing = await this.db.company.findMany({
			where: { kind: input.kind },
			select: { id: true, name: true },
		});
		const byName = new Map(
			existing.map((row) => [sameNameKey(row.name), row.id]),
		);

		// One at a time, because two rows in one file can be the same app and the
		// second has to find the first.
		for (const row of input.rows) {
			const key = sameNameKey(row.name) || row.name;
			const id = (await this.identified(row)) ?? byName.get(key);

			if (id) {
				const updated = await this.fillBlanks(id, row, input.kind);
				if (updated === null) result.conflicts.push({ id, name: row.name });
				else if (updated) result.updated.push({ id, name: row.name });
				else result.unchanged += 1;
				byName.set(key, id);
				continue;
			}

			const domain = normalizeDomain(row.domain);
			const created = await this.db.company.create({
				data: {
					name: row.name,
					kind: input.kind,
					source: "IMPORT",
					domain,
					website: domain ? `https://${domain}` : null,
					ownerId: options.ownerId ?? null,
					...(input.kind === "APP" ? { app: { create: appData(row) } } : {}),
				},
				select: { id: true, name: true },
			});

			byName.set(key, created.id);
			result.created.push(created);
		}

		if (result.created.length > 0) {
			await this.agent.backfill({
				kind: input.kind === "APP" ? "app-profile" : "company-profile",
				reason: "Imported from a list",
				companyIds: result.created.map((row) => row.id),
				budget: input.kind === "APP" ? 1 : 4,
				priority: 10,
			});
		}

		this.logger.log({
			message: "Organisations imported",
			kind: input.kind,
			created: result.created.length,
			updated: result.updated.length,
			unchanged: result.unchanged,
		});

		return result;
	}

	private async identified(row: ImportRow): Promise<string | undefined> {
		const appStoreId = appStoreIdFrom(row.appStoreUrl);
		if (appStoreId) {
			const app = await this.db.appProfile.findUnique({
				where: { appStoreId },
				select: { companyId: true },
			});
			if (app) return app.companyId;
		}

		const domain = normalizeDomain(row.domain);
		if (!domain) return undefined;

		const company = await this.db.company.findUnique({
			where: { domain },
			select: { id: true },
		});
		return company?.id;
	}

	private async fillBlanks(
		id: string,
		row: ImportRow,
		kind: ImportInput["kind"],
	): Promise<boolean | null> {
		const company = await this.db.company.findUniqueOrThrow({
			where: { id },
			select: { kind: true, domain: true, website: true, app: true },
		});

		if (company.kind !== kind) return null;

		const data: Prisma.CompanyUpdateInput = {};
		const domain = normalizeDomain(row.domain);

		if (domain && !company.domain) {
			data.domain = domain;
			if (!company.website) data.website = `https://${domain}`;
		}

		if (kind === "APP") {
			const incoming = appData(row);
			const fill: Prisma.AppProfileUpdateInput = {};

			if (incoming.appStoreId && !company.app?.appStoreId) {
				fill.appStoreId = incoming.appStoreId;
				fill.appStoreUrl = incoming.appStoreUrl;
			}

			// The three move together or not at all: a figure under somebody
			// else's name and date is a different claim.
			if (
				incoming.monthlyRevenueUsd !== undefined &&
				isNewer(incoming, company.app)
			) {
				fill.monthlyRevenueUsd = incoming.monthlyRevenueUsd;
				fill.monthlyRevenueSource = incoming.monthlyRevenueSource;
				fill.monthlyRevenueAsOf = incoming.monthlyRevenueAsOf ?? null;
			}

			if (Object.keys(fill).length > 0) {
				data.app = { upsert: { create: incoming, update: fill } };
			}
		}

		if (Object.keys(data).length === 0) return false;

		await this.db.company.update({ where: { id }, data });
		return true;
	}
}

type AppData = {
	appStoreId?: string;
	appStoreUrl?: string;
	monthlyRevenueUsd?: number;
	monthlyRevenueSource?: string;
	monthlyRevenueAsOf?: Date;
};

function appData(row: ImportRow): AppData {
	const appStoreId = appStoreIdFrom(row.appStoreUrl);

	return {
		...(appStoreId
			? { appStoreId, appStoreUrl: appStoreUrlFor(appStoreId) }
			: {}),
		...(row.monthlyRevenueUsd === undefined
			? {}
			: {
					monthlyRevenueUsd: row.monthlyRevenueUsd,
					monthlyRevenueSource: row.monthlyRevenueSource || "Imported list",
					// Left off when the list does not say. Today's date would claim the
					// estimate is fresh, and win against a dated one on the next run.
					...(row.monthlyRevenueAsOf
						? { monthlyRevenueAsOf: new Date(row.monthlyRevenueAsOf) }
						: {}),
				}),
	};
}

function isNewer(
	incoming: AppData,
	current: {
		monthlyRevenueUsd: number | null;
		monthlyRevenueAsOf: Date | null;
	} | null,
): boolean {
	if (current?.monthlyRevenueUsd == null) return true;
	if (!current.monthlyRevenueAsOf || !incoming.monthlyRevenueAsOf) return false;
	return incoming.monthlyRevenueAsOf > current.monthlyRevenueAsOf;
}
