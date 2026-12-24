import { auth, isWorkspaceEmail } from "@crm/auth";
import type { Db } from "@crm/db";
import { Injectable } from "@nestjs/common";
import type { Request } from "express";
import { InjectDatabase } from "../database/database.constants";

export type McpUser = {
	id: string;
	name: string;
	email: string;
	client: { id: string; name: string };
};

@Injectable()
export class McpAuthService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	/**
	 * Who a bearer token speaks for, or null.
	 *
	 * The allow-list is checked on every call and not only when the token was
	 * issued: a token lives for a month by refreshing itself, and somebody taken
	 * off the list has to lose access that afternoon.
	 */
	async userFor(request: Request): Promise<McpUser | null> {
		const authorization = request.get("authorization");
		if (!authorization?.startsWith("Bearer ")) return null;

		const token = await auth.api.getMcpSession({
			headers: new Headers({ authorization }),
		});
		if (!token?.userId || !token.clientId) return null;

		const [user, client] = await Promise.all([
			this.db.user.findUnique({
				where: { id: token.userId },
				select: { id: true, name: true, email: true },
			}),
			this.db.oauthApplication.findUnique({
				where: { clientId: token.clientId },
				select: { clientId: true, name: true, disabled: true },
			}),
		]);

		if (!user || !isWorkspaceEmail(user.email)) return null;
		if (!client || client.disabled) return null;

		return {
			...user,
			client: { id: client.clientId, name: client.name || "Claude" },
		};
	}
}
