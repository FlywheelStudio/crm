import { db } from "@crm/db";
import { isEmployer } from "./employers";
import { slugFromProfileUrl } from "./linkdapi";
import { splitName } from "./names";
import { storePortrait } from "./portrait";
import { readProfile } from "./profiles";
import { scheduleTask } from "./tasks";
import { tregEnabled } from "./treg";

export type AddedPerson =
	| { added: true; contactId: string; name: string; note: string }
	| { added: false; contactId?: string; reason: string };

/**
 * Creates a contact out of a LinkedIn profile, if and only if the profile says
 * they work at this organisation now. The model proposes who to look at; it
 * does not get to say who works here.
 */
export async function addPersonFromProfile({
	companyId,
	linkedinUrl,
}: {
	companyId: string;
	linkedinUrl: string;
}): Promise<AddedPerson> {
	const slug = slugFromProfileUrl(linkedinUrl);
	if (!slug) {
		return { added: false, reason: "That is not a LinkedIn profile link." };
	}

	const company = await db.company.findUnique({
		where: { id: companyId },
		select: {
			name: true,
			domain: true,
			app: { select: { developerName: true } },
		},
	});
	if (!company) return { added: false, reason: "No such organisation." };

	const known = await db.contact.findFirst({
		where: {
			linkedinUrl: { contains: `/in/${slug}`, mode: "insensitive" },
		},
		select: { id: true, linkedinUrl: true, companyId: true },
	});
	const isKnown =
		known &&
		slugFromProfileUrl(known.linkedinUrl)?.toLowerCase() === slug.toLowerCase();

	const result = await readProfile(slug, { companyId });
	if (!result.ok) {
		return {
			added: false,
			reason: result.missing ? "No such profile." : result.reason,
		};
	}

	const profile = result.data;
	const org = {
		name: company.name,
		domain: company.domain,
		developerName: company.app?.developerName,
	};

	if (!profile.positions.some((job) => isEmployer(job.name, org))) {
		const employers = profile.positions.map((job) => job.name).join(", ");
		return {
			added: false,
			reason: employers
				? `Their profile says they work at ${employers}, not here.`
				: "Their profile does not say where they work, so there is nothing to tie them to this organisation.",
		};
	}

	if (isKnown) {
		if (known.companyId === null) {
			await db.contact.update({
				where: { id: known.id },
				data: { companyId },
			});
		} else if (known.companyId !== companyId) {
			await db.contactAffiliation.upsert({
				where: { contactId_companyId: { contactId: known.id, companyId } },
				create: { contactId: known.id, companyId },
				update: {},
			});
		}
		return {
			added: false,
			contactId: known.id,
			reason: "Already a contact. They are matched to this organisation.",
		};
	}

	const name =
		profile.firstName && profile.lastName
			? { firstName: profile.firstName, lastName: profile.lastName }
			: splitName(profile.fullName ?? "");
	if (!name) return { added: false, reason: "The profile has no name on it." };

	const twin = await db.contact.findFirst({
		where: {
			companyId,
			firstName: { equals: name.firstName, mode: "insensitive" },
			lastName: name.lastName
				? { equals: name.lastName, mode: "insensitive" }
				: null,
		},
		select: { id: true },
	});
	if (twin) {
		return {
			added: false,
			contactId: twin.id,
			reason:
				"Somebody of that name is already here. Record the profile on them instead of adding them twice.",
		};
	}

	const contact = await db.contact.create({
		data: {
			...name,
			companyId,
			linkedinUrl: profile.profileUrl,
			title: jobTitle(profile.headline),
			source: "MANUAL",
		},
		select: { id: true },
	});

	await storePortrait({
		contactId: contact.id,
		sourceUrl: profile.photoUrl,
		verified: true,
	});

	if (tregEnabled()) {
		await scheduleTask({
			contactId: contact.id,
			kind: "contact-details",
			reason: `Found working at ${company.name}`,
			dueAt: new Date(),
			priority: 40,
			budget: 3,
		});
	}

	return {
		added: true,
		contactId: contact.id,
		name: [name.firstName, name.lastName].filter(Boolean).join(" "),
		note: tregEnabled()
			? "Their email address is being looked for separately. Do not look for it yourself."
			: "No email lookup is configured here.",
	};
}

/**
 * A headline is a title until somebody makes it a slogan. "Co-founder at
 * Larder" is a job; "Helping busy families eat well" is not, and it would sit in
 * the title column looking like one.
 */
export function jobTitle(headline: string | null): string | null {
	const lead = headline?.split(/\s+(?:at|@)\s+|\s[|•·]\s|,/i)[0]?.trim();
	if (!lead || lead.length > 60) return null;
	return /\b(founder|ceo|cto|coo|cmo|cpo|cfo|chief|head|director|manager|lead|engineer|developer|designer|president|owner|partner|vp|marketer|producer|analyst|consultant|officer)\b/i.test(
		lead,
	)
		? lead
		: null;
}
