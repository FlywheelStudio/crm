import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { TrpcModule } from "../trpc/trpc.module";
import { CompaniesRouter } from "./companies.router";
import { CompaniesService } from "./companies.service";
import { CompanyDirectoryService } from "./company-directory.service";
import { CompanyImportService } from "./company-import.service";
import { FaviconService } from "./favicon.service";

@Module({
	imports: [TrpcModule, AgentModule],
	providers: [
		CompaniesService,
		CompanyDirectoryService,
		CompanyImportService,
		CompaniesRouter,
		FaviconService,
	],
	exports: [
		CompaniesService,
		CompanyDirectoryService,
		CompanyImportService,
		FaviconService,
	],
})
export class CompaniesModule {}
