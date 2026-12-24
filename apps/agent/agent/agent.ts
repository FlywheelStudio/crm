import "@crm/env/load";

import { DEFAULT_AGENT_MODEL } from "@crm/db/settings";
import { defineAgent, defineDynamic } from "eve";
import { capabilities } from "./lib/capabilities";
import { selectedModel } from "./lib/model";

for (const capability of capabilities()) {
	console.log(
		`[agent] ${capability.enabled ? "on " : "off"}  ${capability.label} (${capability.env})`,
	);
}

// Read when the agent is built. On a host whose disk does not outlive a restart,
// conversations have to be kept in the database instead of under `.eve`.
const world = process.env.WORKFLOW_WORLD;

export default defineAgent({
	model: defineDynamic({
		fallback: DEFAULT_AGENT_MODEL.id,
		events: { "session.started": () => selectedModel() },
	}),
	...(world ? { experimental: { workflow: { world } } } : {}),
});
