# Plan — Audience to revenue (10x.ing + treg)

Two things are being added, and they are not the same kind of thing:

- **[10x.ing](https://10x.ing)** is a founder community. Members post on X or
  LinkedIn every day, engage with each other's posts, feature each other in
  "best of" lists, and exchange leads and partnerships. **It has no API, no
  webhooks and no export** — there is nothing to connect to. What it produces
  is *relationships and attention*, and those currently happen entirely outside
  the CRM.
- **[treg](https://treg.to)** is a pay-per-call gateway that gives an agent one
  token for ~4,600 tools across 150+ providers: live profile reads, post
  engagers, company and people enrichment, email find and verify, SERP and
  backlink data, plus our own X / LinkedIn accounts connected by OAuth. It has
  an HTTP API, a TypeScript SDK and an MCP server. What it produces is *reach*.

So this is one feature with two halves, not two integrations: **10x.ing is
where demand starts, treg is how the agent sees it, and the CRM is where it is
joined to revenue.** Built separately they would be a "community" field nobody
fills in and a fourth enrichment vendor. Built together they close a loop the
CRM does not have today.

Read with [`agent.md`](../agent.md), [`api.md`](../api.md),
[`design.md`](../design.md) and [`environment.md`](../environment.md). Every
rule in those holds here; where this plan leans on one, it says which.

> **What has been built since.** Phase 2, except the wiring into signals: treg
> is a capability with a cost ledger and a daily cap. Partners shipped, but as
> `Company.kind` (`COMPANY`, `APP`, `PARTNER`) with their own pages, not as the
> flag §2.2 describes. The source order lives in the agent's own clients
> (`profiles.ts`, `company-facts.ts`), not in `lib/lookup.ts`. Channels,
> signals, the posting loop and everything about 10x.ing are **not** built.
> The text below is the plan as it was written, and treg has still not been
> called with a real token.
>
> At the time of writing, nothing in this plan had been built or called. treg's catalogue, prices and
> benchmark figures are the vendor's own claims, read from its public docs on
> 2026-12-24. Phase 2 starts by checking them.

---

## 1. The jobs, and where the CRM stops short

The jobs below come from how an agency actually sells: inbound from a handful
of channels, a triage, a short discovery call, scoping, proposal, contract.

| # | Job | Today | Gap |
| --- | --- | --- | --- |
| 1 | **Win projects** — keep enough good leads arriving | Records appear from Gmail, Calendar and manual entry | Nothing in the CRM *generates* a lead. It only files the ones that email us |
| 2 | **Don't spend time on bad prospects** — triage before the call | The agent identifies who a person is | It does not say whether they are worth a call: company size, funding, whether they can pay |
| 3 | **Arrive prepared** — the sales process is the first impression | `meeting-prep` task, contact brief | No "why now": what they posted, what changed, who introduced them |
| 4 | **Scope well** — know their roadmap and competitors | `research_company` | Thin without a search key; nothing about competitors |
| 5 | **Know which channel pays** | `RecordSource` says *how the row was made* (manual, import, email, calendar) | **Nothing says where the lead came from.** A referral and a cold form fill are indistinguishable, so no channel can be judged |
| 6 | **Keep relationships warm** — past clients, partners, referrers | Timeline, `lastActivityAt` | Partners are not a thing. Referrals given and received are not recorded. A champion changing jobs goes unnoticed |
| 7 | **Stay visible** — distribution is a daily habit | — | Posting happens elsewhere, and the people it reaches are never seen again |

10x.ing is a bet on jobs 1, 6 and 7. treg is leverage on 2, 3 and 4. Job 5 is
the one that tells us whether either was worth it — and it needs neither
vendor, which is why it goes first.

---

## 2. The experience

One loop. Each step is a place in the app a rep already knows, or one new one.

```
  post / partner / listing          (happens on X, LinkedIn, 10x.ing)
            │
            ▼
        SIGNAL          dated, linked, expiring      ← treg reads it
            │
        rep decides     add · dismiss                ← never automatic
            ▼
        RECORD          contact + company, with its channel and referrer
            │
            ▼
         DEAL           inherits the channel
            │
            ▼
       OVERVIEW         won revenue by channel       ← closes the loop
```

### 2.1 Channel — on every record, from day one

A company, contact and deal each carry **where they came from**: a channel
(Website, Referral, Directory, Community, Social, Outbound, Event), an optional
detail ("10x.ing"), and for a referral, **the record that referred them**.

- Set in quick-add; inherited down (company → contact → deal) so it is typed
  once. Editable inline in the sheet like any other field.
- A facet in all three tables — "show me everything that came from Community".
- Synced records (`EMAIL`, `CALENDAR`) arrive with channel **empty, not
  guessed**. A blank is honest; "Website" as a default is a lie that pollutes
  the one report this exists for. The overview counts and surfaces the blanks
  so they get filled.

This is deliberately *not* `RecordSource`. That column answers "which code path
created this row"; channel answers "why does this person know us". Folding one
into the other loses both.

### 2.2 Partners — a kind of company, not a fourth record

A partner is a company we exchange work with rather than sell to. One flag on
`Company`, and two things follow from it:

- **Referrals are visible both ways.** A partner's sheet shows deals they sent
  us (via `referredBy`) with their won value, and referrals we sent them
  (logged as an activity). "Who actually sends us work" becomes a sortable
  column instead of a feeling.
- **Partners are excluded from prospecting.** No signal about a partner is ever
  offered as a lead (§2.3).

No new nav item and no new record kind: `agent.md` already prices a fourth kind
at four layers of edits, and a partner has contacts, a timeline and a domain
like any other company. It is a filter on Companies.

Adding someone met in the community is a paste: **an X or LinkedIn URL in
quick-add** creates the contact with that URL as the identifier, and the
existing `identify` task takes it from there. That is the entire 10x.ing
"import" — there is no directory to sync, and scraping a members-only page is
not something this ships.

### 2.3 Signals — the one new surface

A **signal** is a thing that happened, that can be opened and dated: *commented
on your post on 12 Dec*, *started a new role*, *their company is hiring for the
thing we build*. It is a list in the nav, between Deals and Settings.

Each row: who (name, headline, company if known), what, when, a link to the
source, and whether we already know them. Two actions — **Add** (the only
filled button on the page) and **Dismiss**.

The rules, which are the design:

- **No source link, no signal.** Same principle as `lib/facts.ts` refusing a
  write without a primary source.
- **A rep decides.** A signal never creates a contact or a deal on its own.
  This is `PROBABLE` applied to leads: a correct outcome is a human choosing.
- **A dismissal is remembered** and never re-offered, exactly as a dismissed
  fact proposal is.
- **Every signal expires.** A comment is interesting for a fortnight; a job
  post for six weeks. Expired signals leave the list without being asked.
- **Filtered before shown, with the reason logged**: no company, a partner, an
  existing client, an open deal, a suppressed domain. Expect most engagers to
  be dropped — published runs keep roughly one in seventeen — and say so in
  the UI ("38 people engaged, 3 worth a look") rather than hiding it.
- **Known people are the best signals.** An existing contact engaging with a
  post is not a new lead; it lands on their timeline and bumps the deal they
  are on. That is job 3's "why now".

Accepted signals become a `SIGNAL` activity on the new record's timeline, so
the reason someone is in the CRM is the first thing on their page.

### 2.4 The posting loop

10x.ing's one rule is *post every day*. The CRM's part is making that pay off,
not policing it.

- A rep connects their own X and LinkedIn **through treg's OAuth**, in
  Settings beside the Google connection. Our tokens never touch our database.
- Their posts appear in a **Posts** view under Signals: text, date, reach, and
  the count of signals each produced. A post's row opens the people it reached.
- The overview gets one tile: **signals this week, and how many became
  records.** That is the number that says whether posting is working.

Not in the first cut: a streak counter. The community already enforces the
streak with a lifetime ban; a second scold in the CRM adds nothing and reads as
surveillance in a tool whose whole team can see it. Revisit if asked for.

### 2.5 Triage and prep — treg behind tools that already exist

No new UI. The existing tools get better sources:

| Job | Tool | What treg adds |
| --- | --- | --- |
| 2 — worth a call? | `enrich_company` | Headcount, funding, location when Context.dev is absent or thin |
| 2 — reachable? | `identify_contact` | Email find **then verify**, kept apart: an unverified address is a proposal, never a fact |
| 3 — why now? | `research_person`, `write_brief` | Their recent posts; a **live** profile read |
| 4 — scoping | `research_company` | Competitors, reviews, what they are hiring for |
| 6 — champion moved | `record_job_change` | Live profile read on a `schedule_recheck` |

"Live" matters. Contact databases miss a recent job change about two times in
three; the profile the person edits themselves is the only source worth
`VERIFIED`. That is an evidence weight, not a prompt instruction.

---

## 3. How it fits the architecture

### treg is one more optional capability

- **`TREG_TOKEN`**, in the root `.env`, documented in `.env.example`, declared
  in `apps/agent/turbo.json`. One entry in `lib/capabilities.ts`. Missing means
  the Signals page shows a single empty state explaining what the key adds, and
  every tool falls back to what it had. It never throws.
- **One client, `apps/agent/agent/lib/treg.ts`, and every call goes through
  it.** It sets the token, the cost ceiling (`X-Treg-Route-Max-Cost`) and the
  attribution tags (`X-Treg-Meta: feature=…, task=…`) *in code*. None of those
  are tool arguments the model can omit.
- **Nothing in `apps/api`.** The API's part is writing `AgentTask` rows and
  serving the Signals list. `api.md` rule one, unchanged.
- **Perplexity keeps web research; treg is first for everything else.**
  `PERPLEXITY_API_KEY` stays the source for open-web research and the search
  that finds a LinkedIn slug — those credits are already paid for. For
  profiles, company data, email and signals, treg runs first when
  `TREG_TOKEN` is set, and the existing LinkDAPI and Context.dev clients stay
  as the fallback when it is not. The order is one table in `lib/lookup.ts`,
  not a branch in each tool, so a self-hoster with only the old keys sees no
  change and one with only treg needs a single key.

### Evidence, not confidence

treg returns the provider's answer verbatim; it does not grade it and neither
does the model. New observation kinds in `lib/evidence.ts` —
`linkedin.live-profile`, `social.post-engagement`, `email.verified` — each
priced once. A routed call can fall back between providers, so the observation
records *which* one answered (`X-Treg-Routed-Tool`): two databases agreeing is
two sources only if they are two databases.

### Money is a second budget

`lib/focus.ts` counts calls. treg charges dollars, and a post with 2,000
reactions is not one unit.

- Every call records `X-Treg-Call-Id` and `X-Treg-Cost-Micro` on the
  `AgentEvent` the audit hook already writes.
- A **daily cap** in `AppSetting`, defaulting to **$2**, enforced in
  `lib/treg.ts` before the call, with treg's own per-tag budget as the
  backstop. Hitting it is a normal ending
  with a reason, like running out of research budget.
- Settings shows spend this month by feature. Someone owns the bill, and they
  should not need a second dashboard to read it.
- `X-Treg-Result-State: empty` is still charged. An empty lookup stands the
  record down, the way a finished `portrait` task does for thirty days.

### Work is still rows

`schedules/dispatch.ts` stays the only schedule. Two new task kinds:

- **`audience-sweep`** — pull new engagers for a rep's recent posts. Mechanical:
  a list read and a filter against the CRM. It runs **without `receive`**, for
  the same reason `portrait` does — there is nothing in it to decide, and it
  should not queue behind research sessions. It rebooks itself via `dueAt`.
- **`signal-triage`** — a session, for the survivors: is this company one we
  would take a call from? This is the judgement, so it is the agent's.

### Egress and privacy

treg is a third party, so `skills/data-boundaries.md` applies as written:
derived questions only, nothing from a mailbox in a query.

- **Opt-outs are permanent.** treg answers `451 opted_out` for people who have
  asked not to be looked up. That is recorded and never retried through another
  provider — routing around it would be the one thing worse than not knowing.
- **Reading who engaged with a public post is on, behind its own switch.** It
  is public data about people who did not sign up for this, platform terms on
  it differ, and at least one open-source library refuses to do it at all — so
  it is a setting a self-hoster can turn off, and `SECURITY.md` gains a
  paragraph saying what it sends where. At a $2 daily cap the sweep is bounded
  by money before it is bounded by anything else: it reads the newest posts
  first and stops when the day's budget is gone.
- `SECURITY.md`'s "outbound calls" section names treg alongside the others.

### Data model

```prisma
enum Channel { WEBSITE REFERRAL DIRECTORY COMMUNITY SOCIAL OUTBOUND EVENT OTHER }

// Company, Contact, Deal each gain:
channel              Channel?
channelDetail        String?
referredByCompanyId  String?
referredByContactId  String?

// Company gains:
isPartner            Boolean  @default(false)

model Signal {
  id          String   @id @default(cuid())
  kind        String              // post-engagement, job-change, hiring…
  occurredAt  DateTime
  sourceUrl   String              // required: no link, no signal
  summary     String
  contactId   String?             // set when we already know them
  companyId   String?
  person      Json?               // name, headline, profile URL — only until decided
  postId      String?
  status      SignalStatus @default(NEW)   // NEW, ADDED, DISMISSED, FILTERED
  filterReason String?
  expiresAt   DateTime
  decidedById String?
  createdAt   DateTime @default(now())
  @@unique([kind, sourceUrl, contactId])
}

model Post { id, userId, platform, url @unique, text, publishedAt, reach, sweptAt }
```

`ActivityType` gains `SIGNAL`. `AgentEvent` gains `costMicro` and `callId`.
`AppSetting` gains the daily cap (default $2) and the engager switch (default on). A dismissed signal's
`person` blob is reduced to a hash of the profile URL — enough to never
re-offer it, nothing else kept about someone we chose not to pursue.

### Design

All of it from `packages/ui`, nothing overridden at the call site:

- Signals and Posts are the existing data table; channel is a facet like stage.
- Channel renders as the same white chip as every other secondary value.
  **Add** is the only `primary` on the Signals page; **Dismiss** is ghost, not
  `destructive` — it is undoable from a "Dismissed" tab, and destructive is
  reserved for what cannot be undone.
- One new chart on the overview, *Won by channel*, using the existing
  `dashboard-charts` components and the neutral ramp with brand green for the
  leading bar.
- If the channel chip needs a variant the badge does not have, it is added in
  `packages/ui`.

---

## 4. Phases

Each phase ships something usable on its own, and the first needs no key.

| Phase | What ships | Needs |
| --- | --- | --- |
| **1. Channel and partners** | Channel, referrer and partner flag on all three records; table facets; quick-add by profile URL; *Won by channel* on the overview; the "no channel yet" nudge | Nothing. Migration, API, UI |
| **2. treg as a capability** | `lib/treg.ts`, capability entry, env docs, cost ledger, daily cap, spend in Settings. Wired as the fallback inside `enrich_company`, `get_linkedin_profile`, `identify_contact` | `TREG_TOKEN`. Starts with a one-day spike: run the catalogue against twenty seed records and record real fill rates and prices before anything depends on them |
| **3. Signals** | `Signal` model, `audience-sweep` and `signal-triage`, the Signals page, add / dismiss, the timeline entry | Phase 2 |
| **4. Posting loop** | X / LinkedIn connection in Settings, the Posts view, the overview tile | treg "own connection" OAuth working for both platforms — verify in the phase 2 spike |
| **5. Upkeep** | Champion-moved rechecks on past clients, closed-lost revisited at 90 days, partner referral totals | Phases 1–2 |

Phase 1 is the half of this that is about 10x.ing, and it is worth having even
if treg never gets a key: it is what makes any channel measurable.

---

## 5. Decisions

Made:

1. **Supplement, not replace.** Perplexity for web research; treg first for
   everything else; LinkDAPI and Context.dev kept as fallbacks. Revisit after a
   month of the cost ledger.
2. **Engager reads are on.**
3. **Daily spend cap: $2.**

Still open:

4. **What 10x.ing membership gives us in practice.** The public site shows no
   export or directory access. If the paid tier includes a lead list or partner
   introductions as files or emails, phase 1's import and channel fields are
   where they land — worth confirming before building anything bespoke.
5. **Channel list.** The eight above are generic to an agency. If the real list
   is different (specific directories, for instance), it is cheaper to say so
   now than to migrate an enum.

---

## 6. What this deliberately leaves out

- **Sending.** No sequences, no auto-DMs, no drafted outreach. The agent
  researches; a person writes. Outbound is its own decision with its own
  deliverability and consent problems.
- **Scraping 10x.ing.** No API means no integration, not a headless browser.
- **Lead scoring as a number.** A score is a confidence by another name. The
  triage outcome is a sentence with its evidence, and a rep reads it.
- **A posting streak.** See §2.4.
- **treg's generation tools** (image, video, voice) and its SEO / ads
  catalogue. Real, and not a CRM's job.
