import { z } from "zod";

export const setAgentModelInput = z.object({
	modelId: z.string().trim().min(1).max(200).nullable(),
});

export const setTregCapInput = z.object({
	dailyCapCents: z.number().int().min(0).max(100_000),
});

export type SetAgentModelInput = z.infer<typeof setAgentModelInput>;
