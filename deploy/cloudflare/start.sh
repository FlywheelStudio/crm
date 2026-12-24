#!/usr/bin/env bash
# Runs the API, the app and the agent side by side.
set -euo pipefail
cd "$(dirname "$0")/../.."

# As many at once as the agent has database connections.
export WORKFLOW_POSTGRES_WORKER_CONCURRENCY="${WORKFLOW_POSTGRES_WORKER_CONCURRENCY:-10}"

# Both are safe to repeat, and only one container ever runs. Done here because
# this is the one place that is sure to reach the database.
(cd packages/db && node node_modules/.bin/prisma migrate deploy)
(cd apps/agent && node node_modules/@workflow/world-postgres/bin/setup.js)

(cd apps/api && PORT=3001 exec bun dist/main.js) &
(cd apps/app && exec node node_modules/next/dist/bin/next start -p 3000) &
# Loopback only. Nothing outside this machine should reach the agent, and it
# trusts whoever can.
(cd apps/agent && PORT=2000 exec node node_modules/.bin/eve start --host 127.0.0.1) &

# Asked to stop: the three get the signal too, so let them finish what they are
# doing. The agent may be part-way through an answer.
trap 'wait; exit 0' TERM INT

# One of them stopping is a broken CRM. Exit, and the next request starts a
# fresh container.
wait -n || true
echo "A process stopped; restarting everything." >&2
exit 1
