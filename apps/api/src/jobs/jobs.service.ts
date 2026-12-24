import type { Db } from "@crm/db";
import { BadRequestException, Injectable } from "@nestjs/common";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { InjectDatabase } from "../database/database.constants";
import {
	type FillBlanksInput,
	JOB_LIMIT,
	type Job,
	type ListJobsInput,
	type RunJobInput,
} from "./jobs.contracts";

/**
 * The same person has nothing new to find a week later, and asking costs money
 * each time. A person asking for one record by name is not held to this.
 */
const STAND_DOWN_DAYS = 30;

const TASK: Record<Job, { kind: string; budget: number }> = {
	"app-info": { kind: "app-profile", budget: 1 },
	"company-info": { kind: "company-profile", budget: 8 },
	"find-people": { kind: "find-people", budget: 8 },
	"contact-details": { kind: "contact-details", budget: 3 },
};

export type JobResult = {
	queued: number;
	alreadyQueued: number;
	/** Matched but over the per-run limit, so still to do. */
	remaining: number;
};

/**
 * Asks the agent to go and find something out. Nothing is looked up here: a
 * job is an `AgentTask` row, and `apps/agent` decides what it takes.
 */
@Injectable()
export class JobsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly agent: AgentTriggerService,
	) {}

	async run(input: RunJobInput, reason: string): Promise<JobResult> {
		const ids =
			input.job === "contact-details"
				? await this.existingContacts(input.contactIds ?? [])
				: await this.existingCompanies(input.job, input.companyIds ?? []);

		return this.queue(input.job, ids, reason, 100);
	}

	async fillBlanks(input: FillBlanksInput, reason: string): Promise<JobResult> {
		const since = new Date(Date.now() - STAND_DOWN_DAYS * 24 * 60 * 60 * 1000);
		const ids = await this.missing(input, since);

		const result = await this.queue(
			input.job,
			ids.slice(0, JOB_LIMIT),
			reason,
			50,
		);
		return { ...result, remaining: Math.max(0, ids.length - JOB_LIMIT) };
	}

	async list(input: ListJobsInput) {
		const kinds = Object.values(TASK).map((task) => task.kind);

		const tasks = await this.db.agentTask.findMany({
			where: {
				kind: { in: kinds },
				...(input.state === "queued" ? { finishedAt: null } : {}),
				...(input.state === "finished" ? { finishedAt: { not: null } } : {}),
			},
			orderBy: { createdAt: "desc" },
			take: input.limit,
			select: {
				id: true,
				kind: true,
				reason: true,
				companyId: true,
				contactId: true,
				createdAt: true,
				startedAt: true,
				finishedAt: true,
				outcome: true,
			},
		});

		const [companies, contacts] = await Promise.all([
			this.db.company.findMany({
				where: { id: { in: present(tasks.map((task) => task.companyId)) } },
				select: { id: true, name: true },
			}),
			this.db.contact.findMany({
				where: { id: { in: present(tasks.map((task) => task.contactId)) } },
				select: { id: true, firstName: true, lastName: true },
			}),
		]);

		const names = new Map<string, string>([
			...companies.map((row): [string, string] => [row.id, row.name]),
			...contacts.map((row): [string, string] => [
				row.id,
				[row.firstName, row.lastName].filter(Boolean).join(" "),
			]),
		]);

		return tasks.map((task) => ({
			...task,
			about: names.get(task.companyId ?? task.contactId ?? "") ?? null,
			state: task.finishedAt
				? ("finished" as const)
				: task.startedAt
					? ("running" as const)
					: ("queued" as const),
			createdAt: task.createdAt.toISOString(),
			startedAt: task.startedAt?.toISOString() ?? null,
			finishedAt: task.finishedAt?.toISOString() ?? null,
		}));
	}

	private async queue(
		job: Job,
		ids: string[],
		reason: string,
		priority: number,
	): Promise<JobResult> {
		const { kind, budget } = TASK[job];
		const subject = job === "contact-details" ? "contactIds" : "companyIds";

		const result = await this.agent.backfill({
			kind,
			budget,
			reason,
			priority,
			[subject]: ids,
		});

		// The two that read an organisation up are what its status describes. The
		// others leave it alone, or an unfinished lookup would read as finished
		// and the sweep that retries those would never see it again.
		if (job === "app-info" || job === "company-info") {
			await this.db.company.updateMany({
				where: { id: { in: ids }, enrichmentStatus: { not: "RUNNING" } },
				data: { enrichmentStatus: "PENDING", enrichmentError: null },
			});
		}

		return { ...result, remaining: 0 };
	}

	private async existingCompanies(job: Job, ids: string[]): Promise<string[]> {
		const rows = await this.db.company.findMany({
			where: { id: { in: ids } },
			select: { id: true, name: true, kind: true },
		});
		if (rows.length === 0) {
			throw new BadRequestException("None of those organisations exist.");
		}

		const wrong = rows.find((row) => row.kind !== "APP");
		if (job === "app-info" && wrong) {
			throw new BadRequestException(
				`${wrong.name} is not an app, so there is no store listing to read.`,
			);
		}

		return rows.map((row) => row.id);
	}

	private async existingContacts(ids: string[]): Promise<string[]> {
		const rows = await this.db.contact.findMany({
			where: { id: { in: ids } },
			select: { id: true },
		});
		if (rows.length === 0) {
			throw new BadRequestException("None of those contacts exist.");
		}
		return rows.map((row) => row.id);
	}

	private async missing(
		{ job, kind }: FillBlanksInput,
		since: Date,
	): Promise<string[]> {
		const recent = await this.db.agentTask.findMany({
			where: { kind: TASK[job].kind, finishedAt: { gte: since } },
			select: { companyId: true, contactId: true },
		});
		const oldestFirst = { createdAt: "asc" as const };

		if (job === "contact-details") {
			const rows = await this.db.contact.findMany({
				where: {
					email: null,
					id: { notIn: present(recent.map((task) => task.contactId)) },
					...(kind ? { company: { kind } } : {}),
				},
				orderBy: oldestFirst,
				select: { id: true },
			});
			return rows.map((row) => row.id);
		}

		const rows = await this.db.company.findMany({
			where: {
				id: { notIn: present(recent.map((task) => task.companyId)) },
				...(kind ? { kind } : {}),
				...(job === "app-info"
					? {
							kind: "APP",
							OR: [{ app: null }, { app: { checkedAt: null } }],
						}
					: {}),
				...(job === "company-info"
					? {
							domain: { not: null },
							OR: [{ description: null }, { industry: null }],
						}
					: {}),
				...(job === "find-people"
					? { contacts: { none: {} }, affiliations: { none: {} } }
					: {}),
			},
			orderBy: oldestFirst,
			select: { id: true },
		});
		return rows.map((row) => row.id);
	}
}

function present(ids: (string | null)[]): string[] {
	return ids.filter((id): id is string => id !== null);
}
