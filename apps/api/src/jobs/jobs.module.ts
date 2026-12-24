import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { TrpcModule } from "../trpc/trpc.module";
import { JobsRouter } from "./jobs.router";
import { JobsService } from "./jobs.service";

@Module({
	imports: [TrpcModule, AgentModule],
	providers: [JobsService, JobsRouter],
	exports: [JobsService],
})
export class JobsModule {}
