import { db } from "@crm/db";
import { z } from "zod";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { companyKind, importInput } from "../src/companies/companies.contracts";
import { CompanyImportService } from "../src/companies/company-import.service";

/**
 * Loads a list of apps, partners or companies from a JSON file.
 *
 *   bun run --filter=api import:organizations -- APP /absolute/path/apps.json
 *
 * The file is an array of { name, domain?, appStoreUrl?, monthlyRevenueUsd?,
 * monthlyRevenueSource?, monthlyRevenueAsOf? }. Keep it out of this repository,
 * which is public. Running it again only fills blanks.
 */
const [, , kindArg, path] = process.argv;
const kind = companyKind.safeParse(kindArg);

if (!kind.success || !path) {
	console.error(
		"Usage: import-organizations.ts <COMPANY|APP|PARTNER> <file.json>",
	);
	process.exit(1);
}

const parsed = importInput.safeParse({
	kind: kind.data,
	rows: await Bun.file(path).json(),
});
if (!parsed.success) {
	console.error(z.prettifyError(parsed.error));
	process.exit(1);
}

const importer = new CompanyImportService(db, new AgentTriggerService(db));
const result = await importer.run(parsed.data);

console.log(
	`Added ${result.created.length}, updated ${result.updated.length}, unchanged ${result.unchanged}, skipped ${result.conflicts.length}.`,
);
for (const row of result.conflicts) {
	console.log(`Skipped ${row.name}: already a different kind of record.`);
}

await db.$disconnect();
