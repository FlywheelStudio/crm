import { apiUrl, auth, mcpUrl } from "@crm/auth";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { All, Controller, Get, Header, Req, Res } from "@nestjs/common";
import { AllowAnonymous } from "@thallesp/nestjs-better-auth";
import type { Request, Response } from "express";
import { setRequestUserId } from "../logging/request-context";
import { McpAuthService } from "./mcp-auth.service";
import { McpToolsService } from "./mcp-tools.service";

const RESOURCE_METADATA = `${apiUrl.replace(/\/+$/, "")}/.well-known/oauth-protected-resource/mcp`;

/**
 * `AllowAnonymous` because the session guard looks for a cookie and Claude has
 * a bearer token. `userFor` is the guard here, and nothing runs before it.
 */
@Controller()
@AllowAnonymous()
export class McpController {
	constructor(
		private readonly authentication: McpAuthService,
		private readonly tools: McpToolsService,
	) {}

	@All("mcp")
	async handle(@Req() request: Request, @Res() response: Response) {
		const user = await this.authentication.userFor(request);

		if (!user) {
			response
				.status(401)
				.set(
					"WWW-Authenticate",
					`Bearer resource_metadata="${RESOURCE_METADATA}"`,
				)
				.json({
					jsonrpc: "2.0",
					error: { code: -32001, message: "Sign in to the CRM to connect." },
					id: null,
				});
			return;
		}

		setRequestUserId(user.id);

		// Stateless: a server and a transport per request, so any instance can
		// answer any call. There is nothing to stream and no session to resume,
		// which is what GET and DELETE would be for.
		if (request.method !== "POST") {
			response.status(405).set("Allow", "POST").end();
			return;
		}

		const server = this.tools.serverFor(user);
		const transport = new StreamableHTTPServerTransport({
			sessionIdGenerator: undefined,
			enableJsonResponse: true,
		});

		response.on("close", () => {
			void transport.close();
			void server.close();
		});

		await server.connect(transport);
		await transport.handleRequest(request, response, request.body);
	}

	// Clients look for these at the root of the origin, with or without the
	// resource's path on the end. Better Auth only serves them under /api/auth.
	@Get([
		".well-known/oauth-authorization-server",
		".well-known/oauth-authorization-server/mcp",
	])
	@Header("Access-Control-Allow-Origin", "*")
	async authorizationServer() {
		return auth.api.getMcpOAuthConfig();
	}

	@Get([
		".well-known/oauth-protected-resource",
		".well-known/oauth-protected-resource/mcp",
	])
	@Header("Access-Control-Allow-Origin", "*")
	protectedResource() {
		return {
			resource: mcpUrl,
			authorization_servers: [apiUrl.replace(/\/+$/, "")],
			scopes_supported: ["openid", "profile", "email", "offline_access"],
			bearer_methods_supported: ["header"],
		};
	}
}
