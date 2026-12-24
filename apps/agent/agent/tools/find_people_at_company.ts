import { db } from "@crm/db";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { unavailable } from "../lib/capabilities";
import { spend } from "../lib/focus";
import { toFoundPeople } from "../lib/profiles";
import { treg, tregEnabled } from "../lib/treg";

export default defineTool({
	description:
		"Search for people who work at an app, partner or company. Returns names, titles and LinkedIn links to check with add_person_from_linkedin. A result here is somewhere to look, not proof that they work there.",
	inputSchema: z.object({
		companyId: z.string(),
		titles: z
			.array(z.string())
			.max(5)
			.default(["founder", "co-founder", "CEO"])
			.describe("Roles to look for. For an app, whoever runs it."),
		limit: z
			.number()
			.int()
			.min(1)
			.max(10)
			.default(5)
			.describe("Each row costs money. Ask for as few as will do."),
	}),
	async execute({ companyId, titles, limit }) {
		if (!tregEnabled()) {
			return { found: false as const, ...unavailable("TREG_TOKEN") };
		}

		const company = await db.company.findUnique({
			where: { id: companyId },
			select: {
				name: true,
				domain: true,
				app: { select: { developerName: true } },
			},
		});
		if (!company) {
			return { found: false as const, reason: "No such organisation." };
		}

		const charge = spend(2);
		if (!charge.ok) return { found: false as const, reason: charge.reason };

		const result = await treg(
			"treg.people.search",
			{
				...(company.domain
					? { company_domain: company.domain }
					: { q: company.app?.developerName ?? company.name }),
				title: titles,
				limit,
			},
			{ about: { companyId } },
		);

		if (!result.ok) return { found: false as const, reason: result.reason };

		const people = toFoundPeople(result.output);
		return people.length > 0
			? { found: true as const, people }
			: { found: false as const, reason: "Nobody found." };
	},
});
