import type {
	CompanyKind,
	OrgRelationship,
	PersonalRelationship,
} from "@crm/db/enums";
import type { StatusTone } from "@crm/ui/components/status-indicator";

type KindCopy = {
	href: "/companies" | "/apps" | "/partners";
	title: string;
	one: string;
	description: string;
	search: string;
	create: string;
	namePlaceholder: string;
	empty: string;
};

export const KIND: Record<CompanyKind, KindCopy> = {
	COMPANY: {
		href: "/companies",
		title: "Companies",
		one: "Company",
		description: "Every account in the pipeline.",
		search: "Search companies by name or domain…",
		create:
			"Give it a name and a domain. The agent fills in the logo, description, industry, address and socials.",
		namePlaceholder: "Stripe",
		empty: "No companies match this view.",
	},
	APP: {
		href: "/apps",
		title: "Apps",
		one: "App",
		description: "Apps we follow, and the people who make them.",
		search: "Search apps by name, developer or domain…",
		create:
			"Paste its App Store link, or give the full name on the listing. The developer, category, rating and icon are read from there.",
		namePlaceholder: "Name on the App Store",
		empty: "No apps match this view.",
	},
	PARTNER: {
		href: "/partners",
		title: "Partners",
		one: "Partner",
		description: "Who we work with, and who sends us work.",
		search: "Search partners by name or domain…",
		create:
			"Give them a name and a domain. The agent fills in the logo, description, industry, address and socials.",
		namePlaceholder: "Partner name",
		empty: "No partners match this view.",
	},
};

export const KIND_OPTIONS = (Object.keys(KIND) as CompanyKind[]).map(
	(value) => ({ value, label: KIND[value].one }),
);

/** Where we stand with the organisation as a whole. */
export const ORG_RELATIONSHIP: Record<
	OrgRelationship,
	{ label: string; tone: StatusTone }
> = {
	NONE: { label: "No relationship", tone: "neutral" },
	TALKING: { label: "Talking", tone: "info" },
	ACTIVE: { label: "Working together", tone: "success" },
	DORMANT: { label: "Gone quiet", tone: "warning" },
	ENDED: { label: "Ended", tone: "neutral" },
};

export const ORG_RELATIONSHIP_OPTIONS = (
	Object.keys(ORG_RELATIONSHIP) as OrgRelationship[]
).map((value) => ({ value, label: ORG_RELATIONSHIP[value].label }));

/** How well one of us knows one of them. */
export const PERSONAL_RELATIONSHIP: Record<PersonalRelationship, string> = {
	AWARE: "Knows of them",
	MET: "Has met them",
	WARM: "Good relationship",
	CLOSE: "Close",
};
