import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import type { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	affiliationInput,
	affiliationKey,
	contactCreateInput,
	contactIdInput,
	contactListInput,
	contactUpdateArgs,
	factDecisionInput,
	relationshipInput,
} from "./contacts.contracts";
import { ContactsService } from "./contacts.service";

@Router({ alias: "contacts" })
@UseMiddlewares(AuthMiddleware)
export class ContactsRouter {
	constructor(
		@Inject(ContactsService) private readonly contacts: ContactsService,
	) {}

	@Query({ input: contactListInput })
	async list(@Input() input: z.infer<typeof contactListInput>) {
		return this.contacts.list(input);
	}

	@Query({ input: contactIdInput })
	async byId(@Input("id") id: string) {
		return this.contacts.byId(id);
	}

	@Mutation({ input: contactCreateInput })
	async create(@Input() input: z.infer<typeof contactCreateInput>) {
		return this.contacts.create(input);
	}

	@Mutation({ input: contactUpdateArgs })
	async update(@Input() input: z.infer<typeof contactUpdateArgs>) {
		return this.contacts.update(input.id, input.data);
	}

	@Mutation({ input: contactIdInput })
	async enrich(@Input("id") id: string) {
		return this.contacts.enrich(id);
	}

	@Mutation({ input: relationshipInput })
	async setRelationship(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof relationshipInput>,
	) {
		return this.contacts.setRelationship(input, ctx.user.id);
	}

	@Mutation({ input: affiliationInput })
	async addAffiliation(@Input() input: z.infer<typeof affiliationInput>) {
		return this.contacts.addAffiliation(input);
	}

	@Mutation({ input: affiliationKey })
	async removeAffiliation(@Input() input: z.infer<typeof affiliationKey>) {
		return this.contacts.removeAffiliation(input.contactId, input.companyId);
	}

	@Mutation({ input: factDecisionInput })
	async decideFact(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof factDecisionInput>,
	) {
		return this.contacts.decideFact(input, ctx.user.id);
	}
}
