# Esports Organization Management Platform

Multi-tenant platform for running esports organizations: people, custom roles with team and
department scoping, teams and games (Phase 1), followed by accounting and investment analysis,
contracts with approvals and e-signatures, bilingual AI assistants, meetings and integrations.

**Status: all six phases built and tested. Phase 6 (Meetings, Calendar & Integrations, plus a
Qwen3 AI provider) complete — Google Calendar, Notion and both AI providers tested against local
stand-ins; no live external call yet.** Since then, one patch to Phase 4: signers upload an
identity document before signing ([`docs/PATCH-ID-DOCUMENT-SUMMARY.md`](docs/PATCH-ID-DOCUMENT-SUMMARY.md)).
See [`docs/PHASE-6-SUMMARY.md`](docs/PHASE-6-SUMMARY.md),
[`docs/PHASE-5-SUMMARY.md`](docs/PHASE-5-SUMMARY.md),
[`docs/PHASE-4-SUMMARY.md`](docs/PHASE-4-SUMMARY.md),
[`docs/PHASE-3-SUMMARY.md`](docs/PHASE-3-SUMMARY.md),
[`docs/PHASE-2-SUMMARY.md`](docs/PHASE-2-SUMMARY.md) and
[`docs/PHASE-1-SUMMARY.md`](docs/PHASE-1-SUMMARY.md) for what was built and what's deferred,
[`DECISIONS.md`](DECISIONS.md) for technical decisions and open questions, and
[`docs/PERMISSIONS.md`](docs/PERMISSIONS.md) for the generated permission matrix.

## Repository layout

```
apps/api         NestJS 12 on Bun. REST API, auth, authorization, all business logic.
  src/authz        Permission resolution, guards, scope filters (the core security layer)
  src/auth         Sessions, sign-in, password recovery, Discord OAuth
  src/db           Drizzle schema, migration runner     drizzle/  SQL migrations
  src/finance      Ledger, exchange rates, budgets + alerts, reports, exports (PDF/CSV/XLSX/TXT)
  src/rosters      Team rosters and pay terms         src/tournaments  Tournament research
  src/contracts    Contract types/templates, document setup, drafting, approval, clause assistant,
                   electronic signatures (links, codes, ID documents, signing, signature record)
  src/versioning   Append-only version history        src/files  File store (Postgres)
  src/pdf          Shared PDF engine (Chromium + pdf-lib underlay)
  src/ai           AI provider interface: Anthropic and Qwen3 adapters, per-feature routing
  src/assistants   The five AI assistants: read-only lookups, guardrails, background replies,
                   the explicit send-email / apply-offer actions, the lookup log
  src/meetings     Meetings, recurrence, RSVP, reminders (scheduler)
  src/integrations Google Calendar/Drive/Sheets, Notion, Obsidian feed, signed webhooks,
                   Slack/Discord task assignment notifications; encrypted credentials and retry queue
  assets/fonts     Saudi riyal sign font (OFL), embedded in PDFs (signature fonts come from @fontsource)
  test/            Integration tests (real Postgres + Redis) and unit tests
apps/web         Next.js 16 dashboard, Arabic/English with right-to-left support
  src/app/sign     The public signing page (/sign/<token>, no account needed)
packages/shared  Permission catalog, request schemas, response types (used by both apps)
  src/finance      Money math, payroll projection, the report engine and export table model
  src/contracts    Contract schemas, labels, default clause templates, merge fields
  src/assistants   Assistant catalog, request schemas, answer types, Offer Optimizer cost math
  src/meetings     Recurrence and time-zone engine (no date library), meeting/integration schemas
scripts/         obsidian-vault-sync.mjs: companion script members run next to their Obsidian vault
docs/            Phase summaries and the generated permission matrix
```

## Local development

Prerequisites: [Bun](https://bun.sh) 1.4+, plus Postgres 16 and Redis 7 (the included
`docker-compose.yml` starts both, with an `esports_test` database for the test suite).

```bash
bun install
docker compose up -d                       # or use your own Postgres + Redis

cp apps/api/.env.example apps/api/.env     # then fill in DATABASE_URL, REDIS_URL, SESSION_SECRET
cp apps/web/.env.example apps/web/.env.local

bun run db:migrate
bun run dev:api                            # http://localhost:4000  (API docs at /docs)
bun run dev:web                            # http://localhost:3000
```

For local development with docker compose, these values work in `apps/api/.env`:

```
DATABASE_URL=postgres://postgres:devpass@127.0.0.1:5432/esports_dev
REDIS_URL=redis://127.0.0.1:6379/0
SESSION_SECRET=<output of: openssl rand -base64 48>
COOKIE_SECURE=false
MAIL_TRANSPORT=outbox
```

Open http://localhost:3000, choose **Create one** to register the first organization. In
development, invitation, reset and signing-code emails are printed to the API console and stored
in `app.dev_outbox`; the invite dialog also shows the link to copy. Signing links are shown once
when created (contract → Signatures); with the "access code" method no email is needed at all.

### Platform admin

Platform (super) admins are granted from the command line only:

```bash
bun run --cwd apps/api platform-admin grant you@example.com
bun run --cwd apps/api platform-admin list
```

## Checks

```bash
bun run lint            # ESLint (includes a rule against authorizing by role name)
bun run format:check    # Prettier
bun run typecheck       # all workspaces
bun run test            # shared + API integration tests + web catalog tests
```

API tests need Postgres and Redis. The PDF tests also need Chromium (the bundled
`@sparticuz/chromium` is used unless `CHROMIUM_EXECUTABLE_PATH` points to one) and `pdftotext` /
`pdffonts` / `pdfimages` from poppler-utils. Tests never call an external service: the AI
providers (Anthropic, Qwen3), Google Calendar and Notion are replaced by local stand-ins. Set `TEST_LOGS=1` to see API error logs while debugging a test. They default to
`postgres://postgres:devpass@127.0.0.1:5432/esports_test` and `redis://127.0.0.1:6379/1`; override
with `TEST_DATABASE_URL` / `TEST_REDIS_URL`. **They truncate that database**, so never point them at
real data. CI (`.github/workflows/ci.yml`) runs all of the above plus the web build.

`bun run docs:permissions` regenerates `docs/PERMISSIONS.md` after changing the catalog.

## Deployment

### Option A — Web on Vercel, local API through Cloudflare Tunnel (development/test)

The browser calls `/api/*` on the Vercel web origin. Next.js strips the `/api` prefix and
forwards those requests to `API_URL`, preserving first-party session cookies. To connect a local
API:

1. Start the API locally on port 4000, then run `cloudflared tunnel --url http://localhost:4000`.
2. In Vercel project settings, set `API_URL` to the HTTPS URL printed by `cloudflared`, for
   example `https://<tunnel-name>.trycloudflare.com`. Set it for each Vercel environment you use,
   then redeploy.
3. Configure the API's `WEB_APP_URL` as `https://anxil-esportproject.vercel.app` and set
   `COOKIE_SECURE=true` (the local API otherwise defaults to insecure cookies). Keep
   `PUBLIC_API_URL` pointed at the web origin's `/api` path so external integrations can reach
   API callbacks.

The API and tunnel must remain running. A Quick Tunnel URL can change when restarted; update
`API_URL` and redeploy when it does. Quick Tunnels are publicly reachable: use test data and do
not expose an API connected to sensitive local or production data. For a permanent deployment,
use a stable, access-controlled tunnel or the hosted API setup in Option B.

### Option B — web on Vercel, API as a container (Railway or Fly.io)

| Piece    | Where                    | Notes                                                                                                                     |
| -------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Web      | Vercel                   | Root directory `apps/web`. Set `API_URL` to the API's public URL.                                                         |
| API      | Railway or Fly.io        | Build with `apps/api/Dockerfile` **from the repo root**. Run `bun src/db/migrate.ts` as the release / pre-deploy command. |
| Database | Supabase Postgres        | Use the direct or session-pooler connection string; with the transaction pooler set `DATABASE_PREPARE=false`.             |
| Redis    | Upstash or Railway Redis | `rediss://` URL.                                                                                                          |

Production checklist:

1. Every variable in `apps/api/.env.example` marked REQUIRED is set; `SESSION_SECRET` freshly
   generated; `COOKIE_SECURE` left unset (defaults on).
2. `WEB_APP_URL` is the exact public web URL.
3. `MAIL_TRANSPORT=smtp` with a provider (the API refuses to start in production with the outbox).
4. `TRUST_PROXY_HOPS` matches the real number of proxies; check the audit log shows real client
   IPs after the first sign-in.
5. `ORG_SIGNUP_ENABLED=false` once your own organization exists, unless you want public signup.
6. Exchange rates: the API can reach `FX_PROVIDER_URL` (Frankfurter, approved for commercial use).
7. The API image includes Chromium for PDF exports (the Dockerfile installs it); try one PDF
   download after deploying.
8. Optional: configure `LLM_PROVIDER=local` and a reachable OpenAI-compatible `LLM_BASE_URL`
   for a local model, or use `ANTHROPIC_API_KEY` (legacy default when set) and/or `QWEN_API_KEY`
   with `AI_PROVIDER_DEFAULT` / `AI_PROVIDER_OVERRIDES`. See [Local LLM setup](./docs/LOCAL-LLM.md)
   for localhost versus deployed networking. Before relying on any provider, run one real
   conversation with each assistant — this build has only been tested against stand-ins. Web
   search is off unless `ASSISTANT_WEB_SEARCH=on` (it is billed per search). Check cross-border
   data-transfer rules before routing personal data to a hosted provider.
9. Have counsel review the default contract templates (and the signing statement) before using
   them for real contracts, and confirm the use of electronic signatures with the Saudi Esports
   Federation or counsel.
10. Signing codes by email need the SMTP provider; until then use the access-code method.
11. Meetings and integrations: set `PUBLIC_API_URL` (https, reachable by Google and Notion) and a
    dedicated `INTEGRATIONS_ENCRYPTION_KEY`. The scheduler (reminders, sync jobs) runs in every API
    instance; jobs are claimed with row locks, so several instances are safe
    (`SCHEDULER_INTERVAL_SECONDS=0` turns it off on an instance).
12. Optional: Google integrations need an OAuth app (`GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI`,
    redirect `https://<web-app>/api/integrations/google/callback`) and the Calendar, Drive and
    Sheets APIs enabled. Calendar is requested first; linking Drive/Sheets asks for
    `drive.file`/`spreadsheets` scopes using incremental consent. Complete Google's verification
    requirements before production use.
13. `DOCUMENT_ENCRYPTION_KEY` (32+ characters) encrypts signers' identity documents and contract
    party personal/sensitive details; the API refuses to start in production without it. Keep it
    like a backup key. Decide the retention policy for identity documents before collecting real
    ones (see DECISIONS.md).

The browser only talks to the web origin; in Options A/B, Next.js forwards `/api/*` to the API,
and in Option C the Vercel service route does so. This keeps the session cookie first-party.
Don't expose the API's own URL to users.

For deploying the API on Vercel while running inference on a no-token-fee local Ollama model, see
[Vercel API + local LLM guide](./docs/VERCEL-API-FREE-LOCAL-LLM.md). The machine hosting Ollama
must remain online and reachable; infrastructure and network costs may still apply.

### Option C — web and API services on Vercel

The root `vercel.json` configures the existing web/API services, shared-origin API rewrite, daily
scheduler cron, and scheduler daemon. For Supabase/Redis environment setup, migration steps,
health checks, and deployment logs, see [Vercel deployment](./docs/deploy-vercel.md). A reachable
secured model endpoint is required if the API uses a local LLM; a developer laptop's `localhost`
is not available to Vercel.
