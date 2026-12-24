import type { RouterInputs } from "@/lib/trpc/types";

export type Job = RouterInputs["jobs"]["run"]["job"];

export const JOB: Record<Job, { label: string; blanks: string }> = {
	"app-info": {
		label: "App Store details",
		blanks: "Apps with no store listing yet",
	},
	"company-info": {
		label: "Company details",
		blanks: "Records with a website and no description or industry",
	},
	"find-people": {
		label: "Who works there",
		blanks: "Records with nobody on them",
	},
	"contact-details": {
		label: "Email addresses",
		blanks: "People with no email address",
	},
};
