import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

const fallback = (key: string, value: string) => {
	if (!process.env[key]) process.env[key] = value;
};

fallback(
	"DATABASE_URL",
	"postgresql://postgres:postgres@localhost:5432/crm?schema=public",
);
fallback("BETTER_AUTH_SECRET", "test-secret-at-least-32-characters-long");
fallback("API_URL", "http://localhost:3001");
fallback("ALLOWED_SIGN_IN", "example.com");
fallback("GOOGLE_CLIENT_ID", "test-google-client-id");
fallback("GOOGLE_CLIENT_SECRET", "test-google-client-secret");

const { db } = await import("@crm/db");

const RUN = `mcp-${Date.now()}`;
const USER = `user-${RUN}`;
const REDIRECT = "http://localhost:9999/callback";
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");

describe("MCP (e2e)", () => {
	let app: INestApplication;
	let cookie: string;
	let clientId: string;
	let accessToken: string;

	const http = () => request(app.getHttpServer());

	const authorize = (extra: Record<string, string> = {}) =>
		http()
			.get("/api/auth/mcp/authorize")
			.set("Cookie", cookie)
			.query({
				response_type: "code",
				client_id: clientId,
				redirect_uri: REDIRECT,
				scope: "openid profile email offline_access",
				state: "abc",
				code_challenge: challenge,
				code_challenge_method: "S256",
				...extra,
			});

	const rpc = (method: string, params: unknown = {}, token = accessToken) =>
		http()
			.post("/mcp")
			.set("Accept", "application/json, text/event-stream")
			.set("Authorization", `Bearer ${token}`)
			.send({ jsonrpc: "2.0", id: 1, method, params });

	const call = async (name: string, args: unknown) => {
		const response = await rpc("tools/call", { name, arguments: args });
		expect(response.status).toBe(200);
		const { result } = response.body;
		const text = result.content[0].text as string;
		return {
			isError: Boolean(result.isError),
			text,
			data: result.isError ? null : JSON.parse(text),
		};
	};

	beforeAll(async () => {
		const { AppModule } = await import("../src/app.module");
		const fixture = await Test.createTestingModule({
			imports: [AppModule],
		}).compile();
		app = fixture.createNestApplication({ bodyParser: false });
		await app.init();

		const domain = (process.env.ALLOWED_SIGN_IN ?? "")
			.split(",")
			.map((entry) => entry.trim())
			.find((entry) => entry && !entry.includes("@"));

		await db.user.create({
			data: {
				id: USER,
				name: "Test Rep",
				email: `${RUN}@${domain ?? "example.com"}`,
				emailVerified: true,
				updatedAt: new Date(),
			},
		});
		await db.session.create({
			data: {
				id: RUN,
				token: RUN,
				userId: USER,
				expiresAt: new Date(Date.now() + 3_600_000),
				updatedAt: new Date(),
			},
		});
		const signature = createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "")
			.update(RUN)
			.digest("base64");
		cookie = `better-auth.session_token=${encodeURIComponent(`${RUN}.${signature}`)}`;
	});

	afterAll(async () => {
		await db.agentTask.deleteMany({
			where: { OR: [{ companyId: { in: await ours() } }] },
		});
		await db.contact.deleteMany({ where: { lastName: RUN } });
		await db.company.deleteMany({ where: { name: { contains: RUN } } });
		await db.oauthApplication.deleteMany({ where: { name: RUN } });
		await db.user.deleteMany({ where: { id: USER } });
		await app.close();
	});

	const ours = async () =>
		(
			await db.company.findMany({
				where: { name: { contains: RUN } },
				select: { id: true },
			})
		).map((row) => row.id);

	it("turns away a caller with no token, and says where to get one", async () => {
		const response = await http().post("/mcp").send({}).expect(401);
		const header = response.headers["www-authenticate"] as string;
		expect(header).toContain("resource_metadata=");

		const metadata = await http()
			.get(new URL(header.match(/"(.+)"/)?.[1] ?? "").pathname)
			.expect(200);
		expect(metadata.body.resource).toEndWith("/mcp");

		const server = await http()
			.get("/.well-known/oauth-authorization-server")
			.expect(200);
		expect(server.body.registration_endpoint).toContain("/mcp/register");
		expect(server.body.issuer).toBe(metadata.body.authorization_servers[0]);
	});

	it("turns away a made-up token", async () => {
		expect((await rpc("tools/list", {}, "nonsense")).status).toBe(401);
	});

	it("never hands out a code without asking the person", async () => {
		const registered = await http()
			.post("/api/auth/mcp/register")
			.send({
				client_name: RUN,
				redirect_uris: [REDIRECT],
				token_endpoint_auth_method: "none",
				grant_types: ["authorization_code", "refresh_token"],
				response_types: ["code"],
			});
		expect(registered.status).toBeLessThan(300);
		clientId = registered.body.client_id;

		for (const prompt of [undefined, "none", "login"]) {
			const response = await authorize(prompt ? { prompt } : {});
			const location = response.headers.location ?? "";
			expect(location).not.toStartWith(REDIRECT);
			expect(location).not.toContain("?code=");
		}
	});

	it("connects once they agree", async () => {
		const asked = await authorize();
		const page = new URL(asked.headers.location ?? "");
		expect(page.pathname).toBe("/connect");

		const agreed = await http()
			.post("/api/auth/oauth2/consent")
			.set("Cookie", cookie)
			.set("Origin", process.env.APP_URL ?? "http://localhost:3000")
			.send({
				accept: true,
				consent_code: page.searchParams.get("consent_code"),
			});
		expect(agreed.status).toBe(200);
		const code = new URL(agreed.body.redirectURI).searchParams.get("code");

		const token = await http().post("/api/auth/mcp/token").type("form").send({
			grant_type: "authorization_code",
			client_id: clientId,
			code,
			redirect_uri: REDIRECT,
			code_verifier: verifier,
		});
		expect(token.status).toBe(200);
		accessToken = token.body.access_token;

		const listed = await rpc("tools/list");
		expect(listed.status).toBe(200);
		const names = listed.body.result.tools.map(
			(tool: { name: string }) => tool.name,
		);
		expect(names).toContain("run_research");
		expect(names).toContain("set_my_relationship");
	});

	it("keeps apps and partners apart, and matches people to both", async () => {
		const app = await call("create_organization", {
			name: `App ${RUN}`,
			kind: "APP",
			source: "test",
		});
		const partner = await call("create_organization", {
			name: `Partner ${RUN}`,
			kind: "PARTNER",
			source: "test",
		});
		const person = await call("create_contact", {
			firstName: "Robin",
			lastName: RUN,
			companyId: app.data.id,
			source: "test",
		});
		await call("link_contact", {
			contactId: person.data.id,
			companyId: partner.data.id,
			title: "Advisor",
			source: "test",
		});
		await call("set_my_relationship", {
			contactId: person.data.id,
			strength: "WARM",
		});

		const apps = await call("list_organizations", { kind: "APP", q: RUN });
		expect(apps.data.total).toBe(1);

		const seen = await call("get_organization", { id: partner.data.id });
		expect(seen.data.contacts).toHaveLength(1);
		expect(seen.data.contacts[0]).toMatchObject({
			title: "Advisor",
			affiliated: true,
			knownBy: [{ strength: "WARM", user: { id: USER } }],
		});

		const again = await call("create_organization", {
			name: `app ${RUN}`,
			kind: "APP",
			source: "test",
		});
		expect(again.data.created).toBe(false);
	});

	it("fills blanks and leaves what is there alone", async () => {
		const [id] = (
			await call("list_organizations", { kind: "PARTNER", q: RUN })
		).data.organizations.map((row: { id: string }) => row.id);

		const first = await call("update_organization", {
			id,
			relationship: "ACTIVE",
			industry: "Design",
			source: "test",
		});
		expect(first.data.updated.sort()).toEqual(["industry", "relationship"]);

		const second = await call("update_organization", {
			id,
			industry: "Law",
			source: "test",
		});
		expect(second.data.updated).toEqual([]);
		expect(second.data.leftAlone[0].field).toBe("industry");
	});

	it("queues research as work for the agent", async () => {
		const [id] = (
			await call("list_organizations", { kind: "APP", q: RUN })
		).data.organizations.map((row: { id: string }) => row.id);

		const result = await call("run_research", {
			job: "find-people",
			companyIds: [id],
		});
		expect(result.data.queued).toBe(1);
		expect(
			await db.agentTask.count({
				where: { companyId: id, kind: "find-people", finishedAt: null },
			}),
		).toBe(1);
	});

	it("imports a list twice without duplicating it", async () => {
		const rows = [
			{ name: `Listed ${RUN}`, monthlyRevenueUsd: 1000 },
			{ name: `listed  ${RUN}!` },
		];
		const first = await call("import_organizations", { kind: "APP", rows });
		expect(first.data.created).toHaveLength(1);
		const second = await call("import_organizations", { kind: "APP", rows });
		expect(second.data.created).toHaveLength(0);
	});

	it("answers a bad id with a sentence rather than a stack", async () => {
		const result = await call("get_contact", { id: "nope" });
		expect(result.isError).toBe(true);
		expect(result.text).toContain("No contact");
	});

	it("stops working the moment they are off the list", async () => {
		const list = process.env.ALLOWED_SIGN_IN;
		process.env.ALLOWED_SIGN_IN = "somewhere-else.test";
		try {
			expect((await rpc("tools/list")).status).toBe(401);
		} finally {
			process.env.ALLOWED_SIGN_IN = list;
		}
	});
});
