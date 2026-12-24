import type { Db } from "@crm/db";
import {
	DEFAULT_AGENT_MODEL,
	MICRO_PER_CENT,
	readAgentModel,
	readTregDailyCapCents,
	startOfUtcDay,
	TREG,
	writeAgentModel,
	writeTregDailyCapCents,
} from "@crm/db/settings";
import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import {
	type CatalogModel,
	ModelCatalogService,
} from "./model-catalog.service";

export interface AgentModelSettings {
	selectedId: string | null;
	effectiveId: string;
	defaultId: string;
	effective: CatalogModel | null;
	updatedAt: string | null;
}

export interface ModelCatalogResult {
	models: CatalogModel[];
	available: boolean;
}

@Injectable()
export class SettingsService {
	private readonly logger = new Logger(SettingsService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly catalog: ModelCatalogService,
	) {}

	async agentModel(): Promise<AgentModelSettings> {
		const [model, row] = await Promise.all([
			readAgentModel(this.db),
			this.db.appSetting.findFirst({ select: { updatedAt: true } }),
		]);

		return {
			selectedId: model.isDefault ? null : model.id,
			effectiveId: model.id,
			defaultId: DEFAULT_AGENT_MODEL.id,
			effective: await this.catalog.find(model.id),
			updatedAt: row?.updatedAt.toISOString() ?? null,
		};
	}

	async setAgentModel(modelId: string | null): Promise<AgentModelSettings> {
		if (modelId === null) {
			await writeAgentModel(this.db, null);
			this.logger.log({ message: "Agent model reset to the default" });
			return this.agentModel();
		}

		const models = await this.catalog.models();

		if (!models) {
			throw new BadRequestException(
				"Could not reach the AI Gateway to check that model. Try again in a moment.",
			);
		}

		const chosen = models.find((model) => model.id === modelId);

		if (!chosen) {
			throw new BadRequestException(
				`The AI Gateway does not serve a tool-using model called "${modelId}".`,
			);
		}

		await writeAgentModel(this.db, {
			id: chosen.id,
			contextWindowTokens: chosen.contextWindowTokens,
		});

		this.logger.log({ message: "Agent model changed", modelId: chosen.id });

		return this.agentModel();
	}

	async lookupSpend() {
		const today = startOfUtcDay();
		const monthAgo = new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000);

		const [dailyCapCents, day, month] = await Promise.all([
			readTregDailyCapCents(this.db),
			this.db.vendorSpend.aggregate({
				where: { vendor: TREG, createdAt: { gte: today } },
				_sum: { costMicro: true },
				_count: { _all: true },
			}),
			this.db.vendorSpend.aggregate({
				where: { vendor: TREG, createdAt: { gte: monthAgo } },
				_sum: { costMicro: true },
				_count: { _all: true },
			}),
		]);

		return {
			dailyCapCents,
			today: {
				cents: (day._sum.costMicro ?? 0) / MICRO_PER_CENT,
				calls: day._count._all,
			},
			last30Days: {
				cents: (month._sum.costMicro ?? 0) / MICRO_PER_CENT,
				calls: month._count._all,
			},
		};
	}

	async setTregCap(dailyCapCents: number) {
		await writeTregDailyCapCents(this.db, dailyCapCents);
		this.logger.log({ message: "treg daily cap changed", dailyCapCents });
		return this.lookupSpend();
	}

	async modelCatalog(): Promise<ModelCatalogResult> {
		const models = await this.catalog.models();
		return { models: models ?? [], available: models !== null };
	}
}
