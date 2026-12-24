import { Inject } from "@nestjs/common";
import { Input, Mutation, Query, Router, UseMiddlewares } from "nestjs-trpc";
import type { z } from "zod";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import { fillBlanksInput, listJobsInput, runJobInput } from "./jobs.contracts";
import { JobsService } from "./jobs.service";

@Router({ alias: "jobs" })
@UseMiddlewares(AuthMiddleware)
export class JobsRouter {
	constructor(@Inject(JobsService) private readonly jobs: JobsService) {}

	@Query({ input: listJobsInput })
	async list(@Input() input: z.infer<typeof listJobsInput>) {
		return this.jobs.list(input);
	}

	@Mutation({ input: runJobInput })
	async run(@Input() input: z.infer<typeof runJobInput>) {
		return this.jobs.run(input, "A rep asked for it");
	}

	@Mutation({ input: fillBlanksInput })
	async fillBlanks(@Input() input: z.infer<typeof fillBlanksInput>) {
		return this.jobs.fillBlanks(
			input,
			"A rep asked for every blank to be filled",
		);
	}
}
