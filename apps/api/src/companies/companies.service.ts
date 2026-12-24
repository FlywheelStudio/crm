import {
	type CompanyKind,
	type Db,
	type EnrichmentStatus,
	type OrgRelationship,
	type PersonalRelationship,
	type Prisma,
	Prisma as PrismaNamespace,
	type RecordSource,
} from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import { AgentQueueService } from "../agent/agent-queue.service";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { blankToNull, toCents } from "../crm/values";
import { InjectDatabase } from "../database/database.constants";
import { OPEN_DEAL_STAGES } from "../deals/deal-stage";
import {
	countsByKey,
	FACET_ALL,
	FACET_UNASSIGNED,
	type ListResult,
	ownerFilter,
	paginate,
	resolveOrderBy,
} from "../trpc/list-input";
import { appStoreIdFrom, appStoreUrlFor } from "./app-store";
import type {
	AppUpdateInput,
	CompanyCreateInput,
	CompanyListInput,
	CompanyUpdateInput,
} from "./companies.contracts";
import { normalizeDomain } from "./domain";
import { FaviconService } from "./favicon.service";

const OWNER_SELECT = {
	id: true,
	name: true,
	email: true,
	image: true,
} as const;

const PERSON_SELECT = {
	id: true,
	firstName: true,
	lastName: true,
	email: true,
	title: true,
	imageUrl: true,
	owner: { select: OWNER_SELECT },
	relationships: {
		orderBy: { strength: "desc" },
		select: { strength: true, user: { select: OWNER_SELECT } },
	},
} satisfies Prisma.ContactSelect;

type Person = Prisma.ContactGetPayload<{ select: typeof PERSON_SELECT }>;

export type AppCandidate = {
	appStoreId: string;
	name: string;
	developer: string | null;
	url: string;
};

export type KnownBy = {
	strength: PersonalRelationship;
	user: { id: string; name: string; email: string; image: string | null };
};

function toPerson({ relationships, ...person }: Person, affiliated: boolean) {
	return { ...person, affiliated, knownBy: relationships as KnownBy[] };
}

export type CompanyRow = {
	id: string;
	name: string;
	kind: CompanyKind;
	relationship: OrgRelationship;
	app: {
		category: string | null;
		developerName: string | null;
		rating: number | null;
		monthlyRevenueUsd: number | null;
		monthlyRevenueSource: string | null;
	} | null;
	domain: string | null;
	iconUrl: string | null;
	iconDarkUrl: string | null;
	iconTone: string | null;
	logoUrl: string | null;
	brandColor: string | null;
	industry: string | null;
	enrichmentStatus: EnrichmentStatus;
	queued: boolean;
	source: RecordSource;
	owner: {
		id: string;
		name: string;
		email: string;
		image: string | null;
	} | null;
	contactCount: number;
	openDealCount: number;
	lastActivityAt: string | null;
	createdAt: string;
};

const SORTABLE: Record<
	string,
	(dir: Prisma.SortOrder) => Prisma.CompanyOrderByWithRelationInput
> = {
	name: (dir) => ({ name: dir }),
	domain: (dir) => ({ domain: dir }),
	industry: (dir) => ({ industry: dir }),
	createdAt: (dir) => ({ createdAt: dir }),
	contacts: (dir) => ({ contacts: { _count: dir } }),
	deals: (dir) => ({ deals: { _count: dir } }),
	owner: (dir) => ({ owner: { name: dir } }),
	lastActivity: (dir) => ({ lastActivityAt: { sort: dir, nulls: "last" } }),
	relationship: (dir) => ({ relationship: dir }),
	category: (dir) => ({ app: { category: { sort: dir, nulls: "last" } } }),
	rating: (dir) => ({ app: { rating: { sort: dir, nulls: "last" } } }),
	revenue: (dir) => ({
		app: { monthlyRevenueUsd: { sort: dir, nulls: "last" } },
	}),
};

@Injectable()
export class CompaniesService {
	private readonly logger = new Logger(CompaniesService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly agent: AgentTriggerService,
		private readonly queue: AgentQueueService,
		private readonly favicon: FaviconService,
	) {}

	async list(input: CompanyListInput): Promise<ListResult<CompanyRow>> {
		const where = this.buildWhere(input);
		const { skip, take } = paginate(input);

		const [rows, total, facetCounts] = await Promise.all([
			this.db.company.findMany({
				where,
				skip,
				take,
				orderBy: resolveOrderBy(input, SORTABLE, {
					createdAt: "desc",
				}),
				select: {
					id: true,
					name: true,
					kind: true,
					relationship: true,
					app: {
						select: {
							category: true,
							developerName: true,
							rating: true,
							monthlyRevenueUsd: true,
							monthlyRevenueSource: true,
						},
					},
					domain: true,
					iconUrl: true,
					iconDarkUrl: true,
					iconTone: true,
					logoUrl: true,
					brandColor: true,
					industry: true,
					enrichmentStatus: true,
					source: true,
					owner: { select: OWNER_SELECT },
					_count: {
						select: {
							contacts: true,
							affiliations: true,
							deals: { where: { stage: { in: [...OPEN_DEAL_STAGES] } } },
						},
					},
					lastActivityAt: true,
					createdAt: true,
				},
			}),
			this.db.company.count({ where }),
			this.facetCounts(input),
		]);

		const queued = await this.queue.queuedCompanies(rows.map((row) => row.id));

		return {
			rows: rows.map((row) => ({
				id: row.id,
				name: row.name,
				kind: row.kind,
				relationship: row.relationship,
				app: row.app,
				domain: row.domain,
				iconUrl: row.iconUrl,
				iconDarkUrl: row.iconDarkUrl,
				iconTone: row.iconTone,
				logoUrl: row.logoUrl,
				brandColor: row.brandColor,
				industry: row.industry,
				enrichmentStatus: row.enrichmentStatus,
				queued: queued.has(row.id),
				source: row.source,
				owner: row.owner,
				contactCount: row._count.contacts + row._count.affiliations,
				openDealCount: row._count.deals,
				lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
				createdAt: row.createdAt.toISOString(),
			})),
			total,
			facetCounts,
		};
	}

	async byId(id: string) {
		const company = await this.db.company.findUnique({
			where: { id },
			select: {
				id: true,
				name: true,
				kind: true,
				relationship: true,
				relationshipNote: true,
				app: true,
				domain: true,
				website: true,
				description: true,
				logoUrl: true,
				logoDarkUrl: true,
				iconUrl: true,
				iconDarkUrl: true,
				iconTone: true,
				brandColor: true,
				industry: true,
				subIndustry: true,
				city: true,
				stateCode: true,
				country: true,
				countryCode: true,
				phone: true,
				email: true,
				linkedinUrl: true,
				twitterUrl: true,
				githubUrl: true,
				pricingUrl: true,
				careersUrl: true,
				enrichmentStatus: true,
				enrichedAt: true,
				enrichmentError: true,
				source: true,
				createdAt: true,
				owner: { select: OWNER_SELECT },
				primaryContact: {
					select: {
						id: true,
						firstName: true,
						lastName: true,
						email: true,
						phone: true,
						title: true,
					},
				},
				contacts: {
					orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
					select: PERSON_SELECT,
				},
				affiliations: {
					orderBy: { createdAt: "asc" },
					select: { title: true, contact: { select: PERSON_SELECT } },
				},
				deals: {
					orderBy: [{ stage: "asc" }, { expectedCloseDate: "asc" }],
					select: {
						id: true,
						name: true,
						stage: true,
						amount: true,
						currency: true,
						expectedCloseDate: true,
						owner: { select: OWNER_SELECT },
					},
				},
			},
		});

		if (!company) {
			throw new NotFoundException(`No company with id ${id}.`);
		}

		const {
			deals,
			primaryContact,
			enrichedAt,
			createdAt,
			contacts,
			affiliations,
			app,
			...rest
		} = company;

		const people = [
			...contacts.map((contact) => toPerson(contact, false)),
			// Their title here, or none. The one on the contact is for where they
			// mainly work, and beside this name it would be a claim nobody made.
			...affiliations.map(({ title, contact }) =>
				toPerson({ ...contact, title }, true),
			),
		];

		return {
			...rest,
			contacts: people,
			app: app
				? {
						...app,
						candidates: (app.candidates ?? []) as AppCandidate[],
						releasedAt: app.releasedAt?.toISOString() ?? null,
						updatedOnStoreAt: app.updatedOnStoreAt?.toISOString() ?? null,
						monthlyRevenueAsOf: app.monthlyRevenueAsOf?.toISOString() ?? null,
						checkedAt: app.checkedAt?.toISOString() ?? null,
						createdAt: undefined,
						updatedAt: undefined,
					}
				: null,
			lastJob: await this.queue.lastFinished({ companyId: id }),
			queued: await this.queue.isQueued({ companyId: id }),
			createdAt: createdAt.toISOString(),
			enrichedAt: enrichedAt?.toISOString() ?? null,
			primaryContactId: primaryContact?.id ?? null,
			primaryContact,
			deals: deals.map((deal) => ({
				...deal,
				amount: undefined,
				amountCents: toCents(deal.amount),
				expectedCloseDate: deal.expectedCloseDate?.toISOString() ?? null,
			})),
		};
	}

	async options(q: string) {
		return this.db.company.findMany({
			where: this.searchFilter(q),
			select: { id: true, name: true, domain: true, iconUrl: true, kind: true },
			orderBy: { name: "asc" },
			take: 100,
		});
	}

	async create(input: CompanyCreateInput) {
		const domain = normalizeDomain(input.domain);

		if (domain) {
			const existing = await this.db.company.findUnique({
				where: { domain },
				select: { id: true, name: true },
			});
			if (existing) {
				throw new ConflictException(
					`${existing.name} already uses the domain ${domain}.`,
				);
			}
		}

		const appStoreId = this.appStoreId(input.appStoreUrl);
		if (appStoreId) await this.assertAppStoreIdFree(appStoreId);

		const company = await this.db.company.create({
			data: {
				name: input.name.trim(),
				kind: input.kind,
				...(input.kind === "APP"
					? {
							app: {
								create: appStoreId
									? { appStoreId, appStoreUrl: appStoreUrlFor(appStoreId) }
									: {},
							},
						}
					: {}),
				domain,
				website: domain ? `https://${domain}` : null,
				ownerId: input.ownerId ?? null,
			},
			select: { id: true, name: true, domain: true },
		});

		this.logger.log({
			message: "Company created",
			companyId: company.id,
			domain: company.domain,
		});

		if (input.kind === "APP") {
			await this.agent.appCreated(company.id);
		} else {
			await this.agent.companyCreated(company.id);
		}

		void this.favicon.backfill(company.id, company.domain);

		return company;
	}

	async update(id: string, input: CompanyUpdateInput) {
		const data: Prisma.CompanyUpdateInput = {};

		if (input.name !== undefined) data.name = input.name.trim();
		if (input.website !== undefined) data.website = blankToNull(input.website);
		if (input.description !== undefined) {
			data.description = blankToNull(input.description);
		}
		if (input.industry !== undefined)
			data.industry = blankToNull(input.industry);
		if (input.city !== undefined) data.city = blankToNull(input.city);
		if (input.stateCode !== undefined) {
			data.stateCode = blankToNull(input.stateCode);
		}
		if (input.country !== undefined) data.country = blankToNull(input.country);
		if (input.phone !== undefined) data.phone = blankToNull(input.phone);
		if (input.email !== undefined) data.email = blankToNull(input.email);
		if (input.linkedinUrl !== undefined) {
			data.linkedinUrl = blankToNull(input.linkedinUrl);
		}
		if (input.relationship !== undefined) {
			data.relationship = input.relationship;
		}
		if (input.relationshipNote !== undefined) {
			data.relationshipNote = blankToNull(input.relationshipNote);
		}
		if (input.kind !== undefined) {
			data.kind = input.kind;
			if (input.kind === "APP") {
				data.app = {
					connectOrCreate: { where: { companyId: id }, create: {} },
				};
			}
		}
		if (input.ownerId !== undefined) {
			data.owner = input.ownerId
				? { connect: { id: input.ownerId } }
				: { disconnect: true };
		}

		if (input.domain !== undefined) {
			const domain = normalizeDomain(input.domain);
			if (input.domain.trim() && !domain) {
				throw new BadRequestException(
					`"${input.domain}" is not a domain — try something like "stripe.com".`,
				);
			}
			data.domain = domain;
			const current = await this.db.company.findUnique({
				where: { id },
				select: { domain: true },
			});
			if (current && current.domain !== domain) {
				data.enrichmentStatus = "PENDING";
				data.enrichmentError = null;
				data.iconUrl = null;
				data.iconDarkUrl = null;
				data.iconTone = null;
			}
		}

		try {
			const updated = await this.db.company.update({
				where: { id },
				data,
				select: { id: true, name: true, domain: true },
			});

			if (data.enrichmentStatus === "PENDING") {
				await this.agent.companyCreated(
					id,
					"Domain changed — anything we knew was about a different company",
				);
				void this.favicon.backfill(id, updated.domain);
			}

			return updated;
		} catch (error) {
			throw this.translate(error, id);
		}
	}

	async updateApp(companyId: string, input: AppUpdateInput) {
		const company = await this.db.company.findUnique({
			where: { id: companyId },
			select: { kind: true, app: { select: { appStoreId: true } } },
		});

		if (!company) {
			throw new NotFoundException(`No company with id ${companyId}.`);
		}
		if (company.kind !== "APP") {
			throw new BadRequestException("That organisation is not an app.");
		}

		const data: Prisma.AppProfileUncheckedUpdateInput = {};
		let relisted = false;

		if (input.appStoreUrl !== undefined) {
			const appStoreId = this.appStoreId(input.appStoreUrl);

			if (appStoreId !== (company.app?.appStoreId ?? null)) {
				if (appStoreId) await this.assertAppStoreIdFree(appStoreId);
				relisted = appStoreId !== null;

				// Everything else on the profile was read off the old listing, so it
				// describes a different app the moment the listing changes. The
				// revenue estimate was not, and stays.
				Object.assign(data, {
					appStoreId,
					appStoreUrl: appStoreId ? appStoreUrlFor(appStoreId) : null,
					developerName: null,
					category: null,
					price: null,
					version: null,
					rating: null,
					ratingCount: null,
					releasedAt: null,
					updatedOnStoreAt: null,
					checkedAt: null,
					candidates: PrismaNamespace.DbNull,
				});
			}
		}

		if (input.monthlyRevenueUsd !== undefined) {
			data.monthlyRevenueUsd = input.monthlyRevenueUsd;
			data.monthlyRevenueAsOf =
				input.monthlyRevenueUsd === null ? null : new Date();
			data.monthlyRevenueSource =
				input.monthlyRevenueUsd === null
					? null
					: (blankToNull(input.monthlyRevenueSource ?? "") ??
						"Entered by hand");
		} else if (input.monthlyRevenueSource !== undefined) {
			data.monthlyRevenueSource = blankToNull(input.monthlyRevenueSource);
		}

		await this.db.appProfile.upsert({
			where: { companyId },
			create: {
				...(data as Prisma.AppProfileUncheckedCreateInput),
				companyId,
			},
			update: data,
		});

		if (relisted) {
			await this.db.company.update({
				where: { id: companyId },
				data: { enrichmentStatus: "PENDING", enrichmentError: null },
			});
			await this.agent.appCreated(companyId, "Its App Store listing was set");
		}

		return { id: companyId };
	}

	private appStoreId(input: string | undefined): string | null {
		const id = appStoreIdFrom(input);
		if (input?.trim() && !id) {
			throw new BadRequestException(
				"That is not an App Store link — it should look like https://apps.apple.com/us/app/name/id123456789.",
			);
		}
		return id;
	}

	private async assertAppStoreIdFree(appStoreId: string): Promise<void> {
		const taken = await this.db.appProfile.findUnique({
			where: { appStoreId },
			select: { company: { select: { name: true } } },
		});
		if (taken) {
			throw new ConflictException(
				`${taken.company.name} is already that App Store listing.`,
			);
		}
	}

	async enrich(id: string): Promise<{ id: string; queued: boolean }> {
		const company = await this.db.company.findUnique({
			where: { id },
			select: { id: true },
		});

		if (!company) {
			throw new NotFoundException(`No company with id ${id}.`);
		}

		await this.db.company.update({
			where: { id },
			data: { enrichmentStatus: "PENDING", enrichmentError: null },
		});
		await this.agent.companyRequested(id, "A rep asked for a fresh look");

		return { id, queued: true };
	}

	async research(id: string, actingUserId: string) {
		const company = await this.db.company.findUnique({
			where: { id },
			select: { id: true, domain: true },
		});

		if (!company) {
			throw new NotFoundException(`No company with id ${id}.`);
		}

		if (!company.domain) {
			throw new BadRequestException(
				"There is nothing to read without a domain — add one first.",
			);
		}

		await this.agent.companyRequested(
			id,
			`Briefing requested by a rep (${actingUserId})`,
		);

		return { ok: true as const, queued: true as const };
	}

	async setPrimaryContact(companyId: string, contactId: string | null) {
		if (contactId) {
			const contact = await this.db.contact.findUnique({
				where: { id: contactId },
				select: { companyId: true },
			});
			if (!contact) {
				throw new NotFoundException(`No contact with id ${contactId}.`);
			}
			if (contact.companyId !== companyId) {
				throw new BadRequestException(
					"That contact does not work at this company.",
				);
			}
		}

		try {
			return await this.db.company.update({
				where: { id: companyId },
				data: { primaryContactId: contactId },
				select: { id: true, primaryContactId: true },
			});
		} catch (error) {
			throw this.translate(error, companyId);
		}
	}

	private searchFilter(q: string): Prisma.CompanyWhereInput {
		const term = q.trim();
		if (!term) return {};

		return {
			OR: [
				{ name: { contains: term, mode: "insensitive" } },
				{ domain: { contains: term, mode: "insensitive" } },
				{ app: { developerName: { contains: term, mode: "insensitive" } } },
			],
		};
	}

	private scope(input: CompanyListInput): Prisma.CompanyWhereInput {
		return {
			...this.searchFilter(input.q),
			...(input.kind === FACET_ALL ? {} : { kind: input.kind as CompanyKind }),
		};
	}

	private buildWhere(input: CompanyListInput): Prisma.CompanyWhereInput {
		const where: Prisma.CompanyWhereInput = {
			...this.scope(input),
			...ownerFilter(input.owner),
		};

		if (input.industry !== FACET_ALL) {
			where.industry = input.industry;
		}

		if (input.enrichment !== FACET_ALL) {
			where.enrichmentStatus = input.enrichment as EnrichmentStatus;
		}

		if (input.source !== FACET_ALL) {
			where.source = input.source as RecordSource;
		}

		if (input.relationship !== FACET_ALL) {
			where.relationship = input.relationship as OrgRelationship;
		}

		if (input.category !== FACET_ALL) {
			where.app = { category: input.category };
		}

		return where;
	}

	private async facetCounts(input: CompanyListInput) {
		const where = this.scope(input);

		const [owners, industries, enrichment, sources, relationships, categories] =
			await Promise.all([
				this.db.company.groupBy({
					by: ["ownerId"],
					where,
					_count: { _all: true },
				}),
				this.db.company.groupBy({
					by: ["industry"],
					where,
					_count: { _all: true },
				}),
				this.db.company.groupBy({
					by: ["enrichmentStatus"],
					where,
					_count: { _all: true },
				}),
				this.db.company.groupBy({
					by: ["source"],
					where,
					_count: { _all: true },
				}),
				this.db.company.groupBy({
					by: ["relationship"],
					where,
					_count: { _all: true },
				}),
				this.db.appProfile.groupBy({
					by: ["category"],
					where: { company: where },
					_count: { _all: true },
				}),
			]);

		return {
			owner: countsByKey(owners, "ownerId", FACET_UNASSIGNED),
			industry: countsByKey(industries, "industry"),
			enrichment: countsByKey(enrichment, "enrichmentStatus"),
			source: countsByKey(sources, "source"),
			relationship: countsByKey(relationships, "relationship"),
			category: countsByKey(categories, "category"),
		};
	}

	private translate(error: unknown, id: string): unknown {
		if (error instanceof PrismaNamespace.PrismaClientKnownRequestError) {
			if (error.code === "P2025") {
				return new NotFoundException(`No company with id ${id}.`);
			}
			if (error.code === "P2002") {
				return new ConflictException(
					"Another company already uses that domain.",
				);
			}
		}
		return error;
	}
}
