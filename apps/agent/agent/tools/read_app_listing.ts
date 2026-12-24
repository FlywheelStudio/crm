import { defineTool } from "eve/tools";
import { z } from "zod";
import { runAppProfile } from "../lib/app-profile";

export default defineTool({
	description:
		"Read an app's App Store listing onto its record: developer, category, rating, price, icon, website. Free. If several listings could be it, they are left on the record for a person to choose.",
	inputSchema: z.object({ companyId: z.string() }),
	async execute({ companyId }) {
		const { status, outcome } = await runAppProfile(companyId);
		return { read: status === "COMPLETE", reason: outcome };
	},
});
