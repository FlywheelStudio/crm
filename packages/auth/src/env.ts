import "@crm/env/load";

const DEFAULT_API_URL = "http://localhost:3001";
const DEFAULT_APP_URL = "http://localhost:3000";

const optional = (key: string): string | undefined => {
	const value = process.env[key];
	return value && value.length > 0 ? value : undefined;
};

const googleCredentials = ():
	| { clientId: string; clientSecret: string }
	| undefined => {
	const clientId = optional("GOOGLE_CLIENT_ID");
	const clientSecret = optional("GOOGLE_CLIENT_SECRET");

	if (!clientId || !clientSecret) {
		if (clientId || clientSecret) {
			throw new Error(
				"GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together.",
			);
		}
		return undefined;
	}

	return { clientId, clientSecret };
};

const configuredApiUrl = optional("API_URL") ?? optional("BETTER_AUTH_URL");

const apiUrl = configuredApiUrl ?? DEFAULT_API_URL;

/** Where Claude connects. Also the OAuth resource it is handed a token for. */
const mcpUrl = `${apiUrl.replace(/\/+$/, "")}/mcp`;

const appUrls = (optional("APP_URL") ?? DEFAULT_APP_URL)
	.split(",")
	.map((origin) => origin.trim())
	.filter(Boolean);

const appUrl = appUrls[0] ?? DEFAULT_APP_URL;

const isProduction = process.env.NODE_ENV === "production";

export const env = {
	appUrl: apiUrl,
	/**
	 * What Better Auth calls itself. The MCP connection publishes it as the OAuth
	 * issuer, so it has to be a value and not whatever host a request arrived on.
	 * A deployment that never set one keeps the old behaviour of inferring it,
	 * rather than starting to claim it is localhost.
	 */
	baseUrl: configuredApiUrl ?? (isProduction ? undefined : DEFAULT_API_URL),
	google: googleCredentials(),
	cookieDomain: optional("AUTH_COOKIE_DOMAIN"),
	trustedOrigins: [...new Set([...appUrls, apiUrl])],
	isProduction,
} as const;

export { apiUrl, appUrl, mcpUrl };
