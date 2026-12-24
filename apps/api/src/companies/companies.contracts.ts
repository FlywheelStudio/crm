import { CompanyKind, OrgRelationship } from "@crm/db";
import { z } from "zod";
import { listInput } from "../trpc/list-input";

export const companyListInput = listInput.extend({
	owner: z.string().default("all"),
	industry: z.string().default("all"),
	enrichment: z.string().default("all"),
	source: z.string().default("all"),
	kind: z.string().default("all"),
	relationship: z.string().default("all"),
	category: z.string().default("all"),
});

export type CompanyListInput = z.infer<typeof companyListInput>;

export const companyKind = z.enum(CompanyKind);
export const orgRelationship = z.enum(OrgRelationship);

export const companyCreateInput = z.object({
	name: z.string().trim().min(1, "A company needs a name."),
	domain: z.string().trim().optional(),
	ownerId: z.string().nullable().optional(),
	kind: companyKind.default("COMPANY"),
	appStoreUrl: z.string().trim().optional(),
});

export type CompanyCreateInput = z.infer<typeof companyCreateInput>;

const companyUpdateInput = z.object({
	name: z.string().trim().min(1).optional(),
	domain: z.string().optional(),
	website: z.string().optional(),
	description: z.string().optional(),
	industry: z.string().optional(),
	city: z.string().optional(),
	stateCode: z.string().optional(),
	country: z.string().optional(),
	phone: z.string().optional(),
	email: z.string().optional(),
	linkedinUrl: z.string().optional(),
	ownerId: z.string().nullable().optional(),
	kind: companyKind.optional(),
	relationship: orgRelationship.optional(),
	relationshipNote: z.string().max(2000).optional(),
});

export type CompanyUpdateInput = z.infer<typeof companyUpdateInput>;

export const companyUpdateArgs = z.object({
	id: z.string(),
	data: companyUpdateInput,
});

export const companyIdInput = z.object({ id: z.string() });

export const setPrimaryContactInput = z.object({
	companyId: z.string(),
	contactId: z.string().nullable(),
});

export const companyOptionsInput = z.object({
	q: z.string().default(""),
});

export const appUpdateArgs = z.object({
	companyId: z.string(),
	data: z.object({
		appStoreUrl: z.string().optional(),
		monthlyRevenueUsd: z.number().int().min(0).nullable().optional(),
		monthlyRevenueSource: z.string().trim().max(200).optional(),
	}),
});

export type AppUpdateInput = z.infer<typeof appUpdateArgs>["data"];

export const importRow = z.object({
	name: z.string().trim().min(1).max(200),
	domain: z.string().trim().optional(),
	appStoreUrl: z.string().trim().optional(),
	monthlyRevenueUsd: z.number().int().min(0).optional(),
	monthlyRevenueSource: z.string().trim().max(200).optional(),
	monthlyRevenueAsOf: z.iso.date().optional(),
});

export type ImportRow = z.infer<typeof importRow>;

export const importInput = z.object({
	kind: companyKind,
	rows: z.array(importRow).min(1).max(500),
});

export type ImportInput = z.infer<typeof importInput>;
