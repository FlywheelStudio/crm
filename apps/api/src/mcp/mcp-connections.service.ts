import { mcpUrl } from "@crm/auth";
import type { Db } from "@crm/db";
import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";

@Injectable()
export class McpConnectionsService {
	private readonly logger = new Logger(McpConnectionsService.name);

	constructor(@InjectDatabase() private readonly db: Db) {}

	/** The caller's own connections. A colleague's are theirs to see and end. */
	async status(userId: string) {
		const tokens = await this.db.oauthAccessToken.findMany({
			where: { userId, refreshTokenExpiresAt: { gt: new Date() } },
			orderBy: { createdAt: "desc" },
			distinct: ["clientId"],
			select: {
				createdAt: true,
				oauthApplication: { select: { clientId: true, name: true } },
			},
		});

		return {
			url: mcpUrl,
			connections: tokens.map((token) => ({
				clientId: token.oauthApplication.clientId,
				name: token.oauthApplication.name || "Unnamed client",
				lastRenewedAt: token.createdAt.toISOString(),
			})),
		};
	}

	/**
	 * Who is asking, for the consent page. The name is whatever the client typed
	 * when it registered itself, so the page leads with where the access will be
	 * sent, which it cannot make up.
	 */
	async client(clientId: string) {
		const client = await this.db.oauthApplication.findUnique({
			where: { clientId },
			select: { name: true, redirectUrls: true, disabled: true },
		});

		if (!client || client.disabled) {
			throw new NotFoundException("That connection request is not valid.");
		}

		return {
			name: client.name || "An unnamed client",
			destinations: [
				...new Set(client.redirectUrls.split(",").map(destination)),
			],
		};
	}

	async disconnect(clientId: string, userId: string) {
		const { count } = await this.db.oauthAccessToken.deleteMany({
			where: { clientId, userId },
		});
		this.logger.log({ message: "MCP client disconnected", clientId, userId });
		return { ended: count };
	}
}

function destination(redirectUrl: string): string {
	try {
		const url = new URL(redirectUrl);
		return url.host || url.protocol;
	} catch {
		return redirectUrl;
	}
}
