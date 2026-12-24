import { Container, getContainer } from "@cloudflare/containers";

const API_PORT = 3001;
const APP_PORT = 3000;
const START_TIMEOUT_MS = 180_000;

type Env = {
	CRM: DurableObjectNamespace<Crm>;
	/** The public address, without a trailing slash. */
	PUBLIC_URL: string;
	CRON_SECRET: string;
} & Record<string, unknown>;

export class Crm extends Container<Env> {
	defaultPort = APP_PORT;
	requiredPorts = [APP_PORT, API_PORT];
	// The schedule below knocks every five minutes, so this never elapses while
	// that is on. The agent has its own schedule and needs the machine running.
	sleepAfter = "15m";

	constructor(ctx: DurableObjectState<object>, env: Env) {
		super(ctx, env);

		const settings = Object.fromEntries(
			Object.entries(env).filter(
				(entry): entry is [string, string] => typeof entry[1] === "string",
			),
		);

		this.envVars = {
			...settings,
			API_URL: env.PUBLIC_URL,
			APP_URL: env.PUBLIC_URL,
			API_INTERNAL_URL: `http://127.0.0.1:${API_PORT}`,
			AGENT_URL: "http://127.0.0.1:2000",
		};
	}

	/**
	 * A cold start runs the migrations and boots three servers, which takes about
	 * 45 seconds on half a CPU. The library gives up after 20.
	 */
	async forward(request: Request, port: number): Promise<Response> {
		const { status } = await this.getState();
		if (status !== "healthy") {
			try {
				await this.startAndWaitForPorts({
					ports: this.requiredPorts,
					cancellationOptions: {
						instanceGetTimeoutMS: 30_000,
						portReadyTimeoutMS: START_TIMEOUT_MS,
					},
				});
			} catch (error) {
				console.error({ message: "CRM did not start", error: String(error) });
				return new Response("The CRM is starting. Try again in a minute.", {
					status: 503,
					headers: { "retry-after": "30" },
				});
			}
		}
		return this.containerFetch(request, port);
	}
}

/** The API's own paths. Everything else is the app's. */
export function portFor(pathname: string): number | null {
	if (pathname.startsWith("/internal/")) return null;
	if (
		pathname.startsWith("/api/") ||
		pathname === "/mcp" ||
		pathname === "/health" ||
		pathname.startsWith("/.well-known/oauth-")
	) {
		return API_PORT;
	}
	return APP_PORT;
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		const port = portFor(url.pathname);
		if (port === null) return new Response("Not found", { status: 404 });

		const headers = new Headers(request.headers);
		headers.set("x-forwarded-host", url.host);
		headers.set("x-forwarded-proto", url.protocol.slice(0, -1));
		headers.set("x-forwarded-for", headers.get("cf-connecting-ip") ?? "");

		return getContainer(env.CRM).forward(
			new Request(request, { headers }),
			port,
		);
	},

	async scheduled(_controller, env) {
		const response = await getContainer(env.CRM).forward(
			new Request("http://crm/internal/sync/google", {
				method: "POST",
				headers: { authorization: `Bearer ${env.CRON_SECRET}` },
			}),
			API_PORT,
		);
		if (!response.ok) {
			console.error({ message: "Google sync failed", status: response.status });
		}
	},
} satisfies ExportedHandler<Env>;
