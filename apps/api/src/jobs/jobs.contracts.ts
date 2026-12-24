import { z } from "zod";

export const JOBS = [
	"app-info",
	"company-info",
	"find-people",
	"contact-details",
] as const;

export type Job = (typeof JOBS)[number];

/** Most a single request may queue. The remainder is reported, never dropped quietly. */
export const JOB_LIMIT = 200;

export const runJobInput = z
	.object({
		job: z.enum(JOBS),
		companyIds: z.array(z.string()).max(JOB_LIMIT).optional(),
		contactIds: z.array(z.string()).max(JOB_LIMIT).optional(),
	})
	.refine(
		(input) =>
			input.job === "contact-details"
				? Boolean(input.contactIds?.length)
				: Boolean(input.companyIds?.length),
		{
			message:
				"Contact details need contactIds; every other job needs companyIds.",
		},
	);

export type RunJobInput = z.infer<typeof runJobInput>;

export const fillBlanksInput = z.object({
	job: z.enum(JOBS),
	kind: z.enum(["COMPANY", "APP", "PARTNER"]).optional(),
});

export type FillBlanksInput = z.infer<typeof fillBlanksInput>;

export const listJobsInput = z.object({
	state: z.enum(["queued", "finished", "all"]).default("all"),
	limit: z.number().int().min(1).max(100).default(25),
});

export type ListJobsInput = z.infer<typeof listJobsInput>;
