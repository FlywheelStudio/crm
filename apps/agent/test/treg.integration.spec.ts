import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { db } from "@crm/db";
import { writeTregDailyCapCents } from "@crm/db/settings";
import { runAppProfile } from "../agent/lib/app-profile";
import { runContactDetails } from "../agent/lib/contact-details";
import { addPersonFromProfile } from "../agent/lib/people";
import { treg } from "../agent/lib/treg";

const RUN = `treg${Date.now()}`;
const realFetch = globalThis.fetch;
const savedEnv = {
	treg: process.env.TREG_TOKEN,
	rapid: process.env.RAPIDAPI_KEY,
	blob: process.env.BLOB_READ_WRITE_TOKEN,
};
const saved = await db.appSetting.findFirst({
	select: { tregDailyCapCents: true },
});

// A developer's own ledger is in this database too. Only rows written from here
// on are ours to count or remove, and the cap is set on top of what is there.
const OURS = { vendor: "treg", createdAt: { gte: new Date() } };
const before = Math.ceil(
	((
		await db.vendorSpend.aggregate({
			where: { vendor: "treg" },
			_sum: { costMicro: true },
		})
	)._sum.costMicro ?? 0) / 10_000,
);

type Reply = { status?: number; body?: unknown; cost?: number };
let calls: { url: string; headers: Headers; body: Record<string, unknown> }[] =
	[];

function answer(reply: (url: string) => Reply) {
	globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
		const url = String(input);
		calls.push({
			url,
			headers: new Headers(init?.headers),
			body: init?.body ? JSON.parse(String(init.body)) : {},
		});
		const { status = 200, body = {}, cost = 1000 } = reply(url);
		return new Response(JSON.stringify(body), {
			status,
			headers: { "x-treg-cost-micro": String(cost) },
		});
	}) as unknown as typeof fetch;
}

beforeEach(async () => {
	calls = [];
	process.env.TREG_TOKEN = "test";
	delete process.env.RAPIDAPI_KEY;
	delete process.env.BLOB_READ_WRITE_TOKEN;
	await db.vendorSpend.deleteMany({ where: OURS });
	await writeTregDailyCapCents(db, before + 200);
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

afterAll(async () => {
	for (const [key, value] of [
		["TREG_TOKEN", savedEnv.treg],
		["RAPIDAPI_KEY", savedEnv.rapid],
		["BLOB_READ_WRITE_TOKEN", savedEnv.blob],
	] as const) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	await db.vendorSpend.deleteMany({ where: OURS });
	await db.appSetting.updateMany({
		data: { tregDailyCapCents: saved?.tregDailyCapCents ?? null },
	});
	const companies = await db.company.findMany({
		where: { name: { contains: RUN } },
		select: { id: true },
	});
	const ids = companies.map((row) => row.id);
	const people = await db.contact.findMany({
		where: { companyId: { in: ids } },
		select: { id: true },
	});
	await db.agentTask.deleteMany({
		where: {
			OR: [
				{ companyId: { in: ids } },
				{ contactId: { in: people.map((row) => row.id) } },
			],
		},
	});
	await db.contact.deleteMany({ where: { companyId: { in: ids } } });
	await db.company.deleteMany({ where: { id: { in: ids } } });
});

const spent = async () =>
	(
		await db.vendorSpend.aggregate({
			where: OURS,
			_sum: { costMicro: true },
		})
	)._sum.costMicro ?? 0;

describe("the daily cap", () => {
	it("holds when a whole batch asks at once", async () => {
		await writeTregDailyCapCents(db, before + 5);
		answer(() => ({
			body: { output: { full_name: "A" } },
			cost: 20_000,
		}));

		const results = await Promise.all(
			Array.from({ length: 6 }, () =>
				treg("treg.linkedin.user.profile", { linkedin_handle: "a" }),
			),
		);

		expect(results.filter((result) => result.ok)).toHaveLength(2);
		expect(calls).toHaveLength(2);
		expect(await spent()).toBeLessThanOrEqual(50_000);
	});

	it("records what a call really cost", async () => {
		answer(() => ({ body: { output: { full_name: "A" } }, cost: 990 }));
		await treg("treg.linkedin.user.profile", { linkedin_handle: "a" });
		expect(await spent()).toBe(990);
	});

	it("keeps counting a call that never answered", async () => {
		globalThis.fetch = (async () => {
			throw new Error("timeout");
		}) as unknown as typeof fetch;
		await treg("treg.linkedin.user.profile", { linkedin_handle: "a" });
		expect(await spent()).toBe(20_000);
	});

	it("does not call out at all without a token", async () => {
		delete process.env.TREG_TOKEN;
		answer(() => ({}));
		expect((await treg("treg.companies.enrich", {})).ok).toBe(false);
		expect(calls).toHaveLength(0);
		expect(await spent()).toBe(0);
	});
});

const person = async (domain: string) => {
	const company = await db.company.create({
		data: { name: `Co ${RUN} ${domain}`, domain },
	});
	return db.contact.create({
		data: { firstName: "Imogen", lastName: "Hartwell", companyId: company.id },
	});
};

describe("contact details", () => {
	it("writes an address that is checked, theirs and at their employer", async () => {
		const domain = `a-${RUN}.com`;
		const contact = await person(domain);
		answer(() => ({
			body: {
				output: { email: `imogen.hartwell@${domain}` },
				_treg: { verification: { verdict: "valid" } },
			},
		}));

		await runContactDetails(contact.id, "task-a");

		const after = await db.contact.findUniqueOrThrow({
			where: { id: contact.id },
		});
		expect(after.email).toBe(`imogen.hartwell@${domain}`);
		expect(calls[0]?.headers.get("idempotency-key")).toBe("task-a.find");
	});

	it("offers one nobody could confirm, and does not write it", async () => {
		const domain = `b-${RUN}.com`;
		const contact = await person(domain);
		answer((url) =>
			url.endsWith("verify")
				? { body: { output: { status: "catch_all" } } }
				: { body: { output: { email: `imogen@${domain}` } } },
		);

		await runContactDetails(contact.id, "task-b");

		const after = await db.contact.findUniqueOrThrow({
			where: { id: contact.id },
			include: { facts: true },
		});
		expect(after.email).toBeNull();
		expect(after.facts[0]?.status).toBe("PROPOSED");
	});

	it("does not give one address to two people", async () => {
		const domain = `c-${RUN}.com`;
		const first = await person(domain);
		await db.contact.update({
			where: { id: first.id },
			data: { email: `imogen@${domain}` },
		});
		const second = await db.contact.create({
			data: {
				firstName: "Imogen",
				lastName: "Hartwell",
				companyId: first.companyId,
			},
		});
		answer(() => ({
			body: {
				output: { email: `imogen@${domain}` },
				_treg: { verification: { verdict: "valid" } },
			},
		}));

		const outcome = await runContactDetails(second.id, "task-c");
		expect(outcome).toContain("already belongs to");
	});
});

describe("adding somebody", () => {
	it("needs their profile to say they work here now", async () => {
		const company = await db.company.create({
			data: { name: `Larder ${RUN}`, kind: "APP" },
		});
		answer(() => ({
			body: {
				output: { full_name: "Sam Okafor", company_name: "Somewhere Else" },
			},
		}));
		const no = await addPersonFromProfile({
			companyId: company.id,
			linkedinUrl: `https://www.linkedin.com/in/no-${RUN}`,
		});
		expect(no.added).toBe(false);

		answer(() => ({
			body: {
				output: {
					full_name: "Sam Okafor",
					headline: "Founder at Larder",
					company_name: `Larder ${RUN}`,
				},
			},
		}));
		const link = `https://www.linkedin.com/in/yes-${RUN}`;
		const yes = await addPersonFromProfile({
			companyId: company.id,
			linkedinUrl: link,
		});
		expect(yes.added).toBe(true);
		const again = await addPersonFromProfile({
			companyId: company.id,
			linkedinUrl: link,
		});
		expect(again.added).toBe(false);
		expect(await db.contact.count({ where: { companyId: company.id } })).toBe(
			1,
		);
	});
});

describe("an app's listing", () => {
	it("fills blanks and leaves what a person typed", async () => {
		const name = `Larder Meals ${RUN}`;
		const app = await db.company.create({
			data: { name, kind: "APP", description: "Ours", app: { create: {} } },
		});
		answer(() => ({
			body: {
				results: [
					{
						trackId: Number(RUN.slice(-9)),
						trackName: name,
						trackViewUrl: "https://apps.apple.com/us/app/x/id1",
						artistName: "Fernhill Labs",
						sellerUrl: `https://d-${RUN}.com/help`,
						primaryGenreName: "Food & Drink",
						description: "Theirs",
					},
				],
			},
		}));

		expect((await runAppProfile(app.id)).status).toBe("COMPLETE");
		const after = await db.company.findUniqueOrThrow({
			where: { id: app.id },
			include: { app: true },
		});
		expect(after.description).toBe("Ours");
		expect(after.domain).toBe(`d-${RUN}.com`);
		expect(after.app?.category).toBe("Food & Drink");
	});
});
