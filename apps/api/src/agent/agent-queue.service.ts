import type { Db } from "@crm/db";
import { Injectable } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";

@Injectable()
export class AgentQueueService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async queuedCompanies(ids: readonly string[]): Promise<Set<string>> {
		return this.queued("companyId", ids);
	}

	async queuedContacts(ids: readonly string[]): Promise<Set<string>> {
		return this.queued("contactId", ids);
	}

	async isQueued(subject: {
		companyId?: string;
		contactId?: string;
	}): Promise<boolean> {
		const row = await this.db.agentTask.findFirst({
			where: {
				finishedAt: null,
				dueAt: { lte: new Date() },
				...(subject.companyId ? { companyId: subject.companyId } : {}),
				...(subject.contactId ? { contactId: subject.contactId } : {}),
			},
			select: { id: true },
		});

		return row !== null;
	}

	async lastFinished(subject: { companyId?: string; contactId?: string }) {
		const row = await this.db.agentTask.findFirst({
			where: { ...subject, finishedAt: { not: null }, outcome: { not: null } },
			orderBy: { finishedAt: "desc" },
			select: { kind: true, outcome: true, finishedAt: true },
		});

		return row
			? {
					kind: row.kind,
					outcome: row.outcome,
					finishedAt: row.finishedAt?.toISOString() ?? null,
				}
			: null;
	}

	private async queued(
		column: "companyId" | "contactId",
		ids: readonly string[],
	): Promise<Set<string>> {
		if (ids.length === 0) return new Set();

		const rows = await this.db.agentTask.findMany({
			where: { finishedAt: null, [column]: { in: [...ids] } },
			select: { [column]: true },
			distinct: [column],
		});

		return new Set(
			rows
				.map((row) => (row as Record<string, string | null>)[column])
				.filter((id): id is string => id !== null),
		);
	}
}
