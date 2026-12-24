import { describe, expect, it } from "bun:test";
import {
	type Listing,
	matchListing,
	ownDomain,
	toListing,
} from "../agent/lib/app-store";
import { toCompanyUpdate } from "../agent/lib/company-facts";
import { isEmployer } from "../agent/lib/employers";
import { REPORTABLE } from "../agent/lib/evidence";
import { jobTitle } from "../agent/lib/people";
import { toFoundPeople, toProfile } from "../agent/lib/profiles";

const listing = (name: string, id = 1): Listing =>
	toListing({
		trackId: id,
		trackName: name,
		trackViewUrl: `https://apps.apple.com/us/app/x/id${id}?uo=4`,
	}) as Listing;

describe("matching an app to its listing", () => {
	it("takes the one listing with exactly this title", () => {
		const match = matchListing("Larder - meal planner", [
			listing("Larder: Meal Planner", 1),
			listing("Larder Pro", 2),
		]);
		expect(match.listing?.appStoreId).toBe("1");
	});

	it("never decides on one word, however exact", () => {
		const match = matchListing("Larder", [listing("Larder", 1)]);
		expect(match.listing).toBeNull();
		expect("candidates" in match && match.candidates).toHaveLength(1);
	});

	it("does not take one word for two", () => {
		const match = matchListing("Quiet Hours", [listing("QuietHours", 1)]);
		expect(match.listing).toBeNull();
		expect("candidates" in match && match.candidates).toHaveLength(1);
	});

	it("leaves two of the same title to a person", () => {
		const match = matchListing("Quiet Hours", [
			listing("Quiet Hours", 1),
			listing("quiet hours!", 2),
		]);
		expect(match.listing).toBeNull();
	});

	it("does not offer listings that merely came back", () => {
		const match = matchListing("Quiet Hours", [listing("Sleep Sounds")]);
		expect("candidates" in match && match.candidates).toEqual([]);
	});
});

describe("whose domain it is", () => {
	it("keeps a company's own", () => {
		expect(ownDomain("https://www.larder.app/support")).toBe("larder.app");
		expect(ownDomain("https://larder.co.uk")).toBe("larder.co.uk");
	});

	it("refuses one that thousands of developers share", () => {
		expect(ownDomain("https://larder.notion.site/privacy")).toBeNull();
		expect(ownDomain("https://sites.google.com/view/larder")).toBeNull();
		expect(ownDomain("https://larder.unknown-host.com")).toBeNull();
		expect(ownDomain("javascript:alert(1)")).toBeNull();
	});
});

describe("whether somebody works here", () => {
	const org = {
		name: "Larder - Meal Planner",
		domain: "larder.app",
		developerName: "Fernhill Labs, Inc.",
	};

	it("knows the app, its developer and its domain", () => {
		expect(isEmployer("Larder", org)).toBe(true);
		expect(isEmployer("Fernhill Labs", org)).toBe(true);
	});

	it("is not fooled by one name inside another", () => {
		expect(isEmployer("Larder & Sons Catering", org)).toBe(false);
		expect(isEmployer("Labs", org)).toBe(false);
		expect(isEmployer("", org)).toBe(false);
	});
});

describe("reading a profile", () => {
	it("counts only jobs they hold now", () => {
		const result = toProfile("p", {
			full_name: "Paula Marchetti",
			experience: [
				{ company_name: "Larder", is_current: false },
				{ company_name: "Fernhill", is_current: true },
			],
		});
		expect(result.ok && result.data.positions.map((job) => job.name)).toEqual([
			"Fernhill",
		]);
	});

	it("is a miss without a name", () => {
		expect(toProfile("p", { full_name: null }).ok).toBe(false);
	});

	it("takes a title and leaves a slogan", () => {
		expect(jobTitle("Co-founder & CEO at Larder")).toBe("Co-founder & CEO");
		expect(jobTitle("Helping families eat well")).toBeNull();
	});

	it("keeps only rows that name somebody", () => {
		expect(
			toFoundPeople({
				people: [{ name: "Paula", linkedin_url: "nonsense" }, { title: "CEO" }],
			}),
		).toEqual([
			{
				name: "Paula",
				title: null,
				employer: null,
				linkedinUrl: null,
				summary: null,
			},
		]);
	});
});

it("fills only what is blank on a company", () => {
	const update = toCompanyUpdate(
		{
			industry: "Food",
			description: "New",
			headquarters: { city: "Leeds", country_code: "gb" },
			linkedin_url: "https://evil.example/linkedin.com",
		},
		{
			name: "Larder",
			domain: null,
			description: "Typed by a person",
			industry: null,
			city: null,
			country: null,
			countryCode: null,
			phone: null,
			linkedinUrl: null,
			twitterUrl: null,
		},
	);
	expect(update).toEqual({
		industry: "Food",
		city: "Leeds",
		countryCode: "GB",
	});
});

it("does not let the model say it checked an email address", () => {
	expect(REPORTABLE).not.toContain("email.checked-at-employer");
});
