# Running the CRM on Cloudflare

One Worker in front of one container. The container runs the app, the API and
the agent side by side, and all three share one public address.

```
browser, Claude ─→ Worker ─┬─ /api, /mcp, /health, /.well-known/oauth-* → API   :3001
                           └─ everything else                          → app   :3000
every 5 minutes ─→ Worker ─── /internal/sync/google                    → API   :3001
                                                      app → agent (loopback)   :2000
```

- **The database is Postgres, not D1.** The queue and the spending cap lease rows
  with `FOR UPDATE SKIP LOCKED` and hold locks across a transaction, which D1 has
  no equivalent of. Cloudflare sells a managed Postgres, run by PlanetScale and
  billed on the Cloudflare invoice: **Storage & databases → Hyperdrive → Create
  PlanetScale**. Any other Postgres works too.
- **Nothing on the container's disk survives a restart**, so the agent keeps its
  conversations in the same Postgres (`WORKFLOW_WORLD` in the `Dockerfile`).
- **The agent is not reachable from outside.** It listens on loopback and trusts
  whoever can reach it there. The app checks the session before passing anything
  on. `/internal/*` is refused at the Worker for the same reason.
- **The agent's shell is `just-bash`.** There is no Docker or KVM in a container.
  It has no network command at all, which is stricter than the `deny-all` the
  other backends are given.
- **There is one container, always.** Migrations run as it starts and the agent
  runs its own schedule. A deploy or a restart is about a minute of downtime.

## What it costs

Rates as of December 2026, for a container that never sleeps:

| | Per month |
| --- | --- |
| Workers Paid, which containers need | $5 |
| Container memory and disk (`standard-1`) | about $27.50 |
| Container CPU, charged on use | about $1 idle, $26 at most |
| PlanetScale Postgres, the smallest | $5 |

It has to stay awake because the agent's schedule runs inside it.

## Setting it up

You need Docker running, and [Bun](https://bun.sh).

1. Create the database and copy its connection string. Use the direct address
   rather than a pooled one: the agent's queue listens for notifications, and a
   transaction pooler drops those.
2. Decide the address. Without a domain on Cloudflare it is
   `https://crm.<your-subdomain>.workers.dev`. To use your own, add it to
   `wrangler.jsonc`:
   `"routes": [{ "pattern": "crm.example.com", "custom_domain": true }]`.
3. In Google Cloud, add `<address>/api/auth/callback/google` to the OAuth
   client's redirect URIs.
4. Log in, then deploy with the settings in a file you do not commit:

   ```sh
   cd deploy/cloudflare
   bun install
   bunx wrangler login
   bunx wrangler deploy --secrets-file .dev.vars
   ```

`.dev.vars` is ignored by git. It needs:

| | |
| --- | --- |
| `PUBLIC_URL` | The address from step 2, without a trailing slash |
| `DATABASE_URL` | From step 1 |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `ALLOWED_SIGN_IN` | Your email domain, for example `example.com` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From step 3 |
| `CRON_SECRET` | `openssl rand -hex 32` |
| `AGENT_BRIDGE_SECRET` | `openssl rand -hex 32` |
| `AI_GATEWAY_API_KEY` | The agent's model. Without it the CRM works and the agent does not |

Anything else in [`.env.example`](../../.env.example) can go in the same way.
The Worker hands every one of them to the container, except `API_URL`, `APP_URL`,
`API_INTERNAL_URL` and `AGENT_URL`, which it works out from `PUBLIC_URL`.

To change one later: `bunx wrangler secret put NAME`. The container reads its
settings as it starts, so the change applies from its next restart.

## Looking after it

- Logs from all three processes are in the dashboard, under **Workers → crm →
  Observability**, and kept for seven days.
- Is it up: `curl <address>/health`.
- If any of the three stops, the container exits and the next request starts it
  again.
