import { defineTool } from "eve/tools";
import { z } from "zod";
import { unavailable } from "../lib/capabilities";
import { spend } from "../lib/focus";
import { addPersonFromProfile } from "../lib/people";
import { profilesEnabled } from "../lib/profiles";

export default defineTool({
	description:
		"Read a LinkedIn profile and, if it says the person works at this organisation now, add them as a contact there. It refuses anybody whose profile names a different employer or none. That refusal is final; do not look for a way round it.",
	inputSchema: z.object({
		companyId: z.string(),
		linkedinUrl: z
			.string()
			.describe("https://www.linkedin.com/in/… for one person."),
	}),
	async execute(input) {
		if (!profilesEnabled()) {
			return { added: false as const, ...unavailable("TREG_TOKEN") };
		}

		const charge = spend(1);
		if (!charge.ok) return { added: false as const, reason: charge.reason };

		return addPersonFromProfile(input);
	},
});
