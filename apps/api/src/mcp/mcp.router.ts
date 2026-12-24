import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import { mcpClientInput } from "./mcp.contracts";
import { McpConnectionsService } from "./mcp-connections.service";

@Router({ alias: "mcp" })
@UseMiddlewares(AuthMiddleware)
export class McpRouter {
	constructor(
		@Inject(McpConnectionsService)
		private readonly connections: McpConnectionsService,
	) {}

	@Query()
	async status(@Ctx() ctx: AuthedTrpcContext) {
		return this.connections.status(ctx.user.id);
	}

	@Query({ input: mcpClientInput })
	async client(@Input("clientId") clientId: string) {
		return this.connections.client(clientId);
	}

	@Mutation({ input: mcpClientInput })
	async disconnect(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("clientId") clientId: string,
	) {
		return this.connections.disconnect(clientId, ctx.user.id);
	}
}
