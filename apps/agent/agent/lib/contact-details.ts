import { db } from "@crm/db";
import type { Evidence } from "./evidence";
import { recordFact } from "./facts";
import { slugFromProfileUrl } from "./linkdapi";
import { domainOf, nameMatchesLocalPart } from "./names";
import { record, text, treg, tregEnabled } from "./treg";

/**
 * Finds one person's work email address.
 *
 * Two calls at most and nothing to decide, so it runs without a model. What it
 * finds goes through the ledger like anything else: an address that is checked,
 * at their employer and a form of their name is written; anything short of that
 * is a suggestion.
 */
export async function runContactDetails(
	contactId: string,
	taskId: string,
): Promise<string> {
	const contact = await db.contact.findUnique({
		where: { id: contactId },
		select: {
			firstName: true,
			lastName: true,
			email: true,
			linkedinUrl: true,
			companyId: true,
			company: { select: { name: true, domain: true } },
		},
	});

	if (!contact) return "No such contact.";
	if (contact.email) return "They already have an email address.";
	if (!tregEnabled()) {
		return "Finding an email address needs TREG_TOKEN, which this install does not have.";
	}

	const domain = contact.company?.domain ?? null;
	const linkedinUrl = slugFromProfileUrl(contact.linkedinUrl)
		? contact.linkedinUrl
		: null;

	if (!linkedinUrl && !(domain && contact.lastName)) {
		return contact.lastName
			? "Not enough to go on: their organisation has no website and there is no LinkedIn profile."
			: "Not enough to go on without their full name or a LinkedIn profile.";
	}

	const about = { contactId, companyId: contact.companyId };
	const found = await treg(
		"treg.people.email.find",
		{
			...(domain ? { domain } : {}),
			...(contact.lastName
				? { first_name: contact.firstName, last_name: contact.lastName }
				: {}),
			...(linkedinUrl ? { linkedin_url: linkedinUrl } : {}),
		},
		{ about, idempotencyKey: `${taskId}.find` },
	);

	if (!found.ok) {
		return found.missing ? "No email address found for them." : found.reason;
	}

	const email = text(found.output, "email")?.toLowerCase();
	const at = email ? domainOf(email) : null;
	if (!email || !at) return "No email address found for them.";

	let verdict = text(record(found.meta.verification), "verdict");
	if (!verdict) {
		const checked = await treg(
			"treg.people.email.verify",
			{ email },
			{ about, idempotencyKey: `${taskId}.verify` },
		);
		verdict = checked.ok ? text(checked.output, "status", "verdict") : null;
	}

	if (verdict === "invalid") {
		return "The only address found does not accept mail, so it was not kept.";
	}

	const valid = verdict === "valid";
	const theirs =
		domain !== null && (at === domain || at.endsWith(`.${domain}`));
	const named = nameMatchesLocalPart(contact, email.split("@")[0] ?? "");

	const evidence: Evidence[] = [
		valid && theirs && named
			? {
					kind: "email.checked-at-employer",
					detail: `${email} accepts mail, is at ${contact.company?.name}'s domain and is a form of their name`,
				}
			: {
					kind: "email.unconfirmed",
					detail: [
						`${email} was found for them`,
						valid ? null : "nobody could confirm it accepts mail",
						theirs ? null : `it is not at ${domain ?? "a known employer"}`,
						named ? null : "it is not a form of their name",
					]
						.filter(Boolean)
						.join(", but "),
				},
	];

	const result = await recordFact({
		contactId,
		field: "email",
		value: email,
		evidence,
		method: "treg.email",
	});

	if (result.applied) return "Found and confirmed their work email address.";
	if (result.stored) {
		return "Found an address that is not certain. It is waiting on the record for someone to accept.";
	}
	return result.reason ?? "Nothing was kept.";
}
