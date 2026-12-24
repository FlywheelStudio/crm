import { Module } from "@nestjs/common";
import { ActivitiesModule } from "../activities/activities.module";
import { CompaniesModule } from "../companies/companies.module";
import { ContactsModule } from "../contacts/contacts.module";
import { DealsModule } from "../deals/deals.module";
import { JobsModule } from "../jobs/jobs.module";
import { SearchModule } from "../search/search.module";
import { TrpcModule } from "../trpc/trpc.module";
import { McpController } from "./mcp.controller";
import { McpRouter } from "./mcp.router";
import { McpAuthService } from "./mcp-auth.service";
import { McpConnectionsService } from "./mcp-connections.service";
import { McpToolsService } from "./mcp-tools.service";

@Module({
	imports: [
		TrpcModule,
		ActivitiesModule,
		CompaniesModule,
		ContactsModule,
		DealsModule,
		JobsModule,
		SearchModule,
	],
	controllers: [McpController],
	providers: [
		McpAuthService,
		McpConnectionsService,
		McpToolsService,
		McpRouter,
	],
})
export class McpModule {}
