import { EnrichmentStatus } from "@crm/db";
import { defineSchedule } from "eve/schedules";
import crm from "../channels/crm";
import { runAppProfile } from "../lib/app-profile";
import { runContactDetails } from "../lib/contact-details";
import { markRunning, settle } from "../lib/enrichment";
import { runPortrait } from "../lib/portrait";
import {
	claimDue,
	completeTask,
	noteSession,
	retireExhausted,
} from "../lib/tasks";

const BATCH = 5;

export default defineSchedule({
	cron: "* * * * *",
	async run({ receive, waitUntil, appAuth }) {
		waitUntil(
			(async () => {
				try {
					for (const abandoned of await retireExhausted()) {
						await settle(
							abandoned,
							EnrichmentStatus.FAILED,
							"Research was attempted several times and never completed.",
						);
					}
				} catch {}

				const tasks = await claimDue(BATCH);
				if (tasks.length === 0) return;

				await Promise.all(
					tasks.map(async (task) => {
						try {
							if (task.kind === "portrait" && task.contactId) {
								const portrait = await runPortrait({
									contactId: task.contactId,
									spend: () => ({ ok: true }),
								});

								// The outcome is the answer, not a tick. The backfill reads
								// these rows to decide who not to look for again, so "no
								// picture on LinkedIn, not on the company's site" has to
								// survive here — otherwise the only record of a month's worth
								// of paid lookups is that they happened.
								await completeTask(
									task.id,
									portrait.stored
										? `Picture stored from ${portrait.source}.`
										: (portrait.reason ?? "No picture found."),
								);
								return;
							}

							if (task.kind === "app-profile" && task.companyId) {
								await markRunning(task);
								const app = await runAppProfile(task.companyId);
								const failed = app.status === EnrichmentStatus.FAILED;
								await settle(
									task,
									app.status,
									app.status === EnrichmentStatus.COMPLETE
										? undefined
										: app.outcome,
								);
								// The store being down is worth another go when the lease
								// runs out. Every other ending is an answer.
								if (!failed) await completeTask(task.id, app.outcome);
								return;
							}

							if (task.kind === "contact-details" && task.contactId) {
								await completeTask(
									task.id,
									await runContactDetails(task.contactId, task.id),
								);
								return;
							}

							// Finding who works somewhere says nothing about whether the
							// organisation itself was ever looked up, and marking it done
							// would hide it from the sweep that does.
							if (task.kind !== "find-people") await markRunning(task);

							const session = await receive(crm, {
								message: brief(task),
								target: { taskId: task.id },
								auth: {
									...appAuth,
									attributes: {
										taskKind: task.kind,
										reason: task.reason,
										budget: String(task.budget),
										...(task.contactId ? { contactId: task.contactId } : {}),
										...(task.companyId ? { companyId: task.companyId } : {}),
									},
								},
							});

							await noteSession(task.id, session.id);
						} catch (error) {
							const reason =
								error instanceof Error ? error.message : String(error);

							await settle(task, EnrichmentStatus.FAILED, reason).catch(
								() => {},
							);
						}
					}),
				);
			})(),
		);
	},
});

function brief(task: {
	kind: string;
	reason: string;
	contactId: string | null;
	companyId: string | null;
	attempts: number;
}): string {
	const again =
		task.attempts > 1
			? `This is attempt ${task.attempts}; the earlier one did not finish. Carry on from what is already in this thread rather than starting again. `
			: "";

	return again + work(task.kind, task.reason);
}

function work(kind: string, reason: string): string {
	switch (kind) {
		case "identify":
			return "Work out who this contact actually is, and record what you find. Read what we already have before spending anything.";
		case "profile":
		case "recheck":
			return "Bring this contact's record up to date: their background, their current role, and anything that has changed since we last looked.";
		case "meeting-prep":
			return "There is a meeting with this person soon. Make sure whoever is taking it opens the record knowing who they are dealing with.";
		case "company-profile":
			return "Fill in what we know about this company: brand, industry, location, links. Write a brief if there is something worth saying.";
		case "find-people":
			return "Find out who runs this organisation and add them. Two or three people a rep would actually write to is a good result; one is fine, and so is nobody. Use `find_people_at_company`, and `web_search` or `research_company` where that comes back empty, then `add_person_from_linkedin` for each one worth adding. It checks where they work, so do not argue with a refusal.";
		default:
			return `Handle this: ${reason}`;
	}
}
