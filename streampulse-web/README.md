# StreamPulse web

Vite + React portal for StreamPulse. Shared `@streampulse/*` packages are
**Pulse-owned** in-repo workspaces at `../packages/*` (RPR-6). No sibling
`streampulse-backend` checkout is required for package resolution.

**Public `/analytics` is no-login** — it reads hosted production data by default. No beta key, no local backend stack, and no `/setup` flow required for browsing.

```bash
npm install
npm run build:packages   # ensures ../packages/*/dist via root ensure:packages
npm run dev:hosted       # http://localhost:5173 → https://api.streampulse.stream (default)
npm run dev:local        # explicit local StreamPulse backend at http://localhost:8081 (requires opt-in env)
npm run typecheck && npm test && npm run build
```

**Node:** portal CI uses **Node 22 LTS** (`engines.node`). Use Node 22.12 or later in the 22.x line, or Node 24.x. The portal test and deployment tools require these versions.

## API targeting

| Command | Backend | Notes |
|---------|---------|-------|
| `npm run dev` / `dev:hosted` | `https://api.streampulse.stream` | Default — matches production portal |
| `npm run dev:local` | `http://localhost:8081` | Copy `.env.development.localhost.example` → `.env.development.localhost` (sets `VITE_ALLOW_LOCAL_BACKEND=1`). Uses **streampulse-backend** compose — not Streamclone `:8090`. |
| Production build / Pages deploy | `https://api.streampulse.stream` only | `check:backend-url` fails on localhost in bundle |

When a non-hosted backend is active (local dev or custom override), the hub shows a **warning banner** (`HubBackendSourceBanner`) for operators only — production hosted users never see API hostnames.

Copy `.env.development.localhost.example` to `.env.development.localhost` when you need `npm run dev:local` against the StreamPulse backend. Without `VITE_ALLOW_LOCAL_BACKEND=1`, a localhost `VITE_BACKEND_URL` is ignored and the portal stays on hosted production.

**Full checklist:** [`docs/website-portal/local-dev-runbook.md`](../docs/website-portal/local-dev-runbook.md) (hosted-first defaults, troubleshooting, poll discipline).

## Feedback form and Discord (activation inputs)

Both are build-time environment values; neither is committed, and without them the site stays honest:

| Variable | Without a valid value |
|----------|----------------------|
| `VITE_TURNSTILE_SITE_KEY` | The `/support` feedback card shows "unavailable" with the GitHub issue and safe-diagnostics paths. |
| `VITE_PUBLIC_DISCORD_INVITE_URL` | Every Discord link is hidden; `/discord` says the server isn't open yet. Accepts only `https://discord.gg/<code>` or `https://discord.com/invite/<code>`. |

Set them for the whole `pages:deploy:prod` run (the prerender step reads them too). Never
write an invite literal in source — `tests/noDiscordInviteLiterals.test.ts` fails on one. Details:
[`docs/pulse-extension/contracts/activation.md`](../docs/pulse-extension/contracts/activation.md#activation-inputs).

## Troubleshooting local dev

| Symptom | Fix |
|---------|-----|
| Blank page / empty `#root` | Kill stale process on port 5173, restart `npm run dev`, hard refresh |
| Port conflict (Vite on 5174) | Only one dev server; kill zombie on 5173 |
| `@streampulse/*` module errors | `npm install` in portal; run `npm run build:packages` from repo root (`../packages/*/dist`) |
| Hub data looks wrong | Default is hosted — check `sessionStorage.sp.backendUrlOverride` |
| Local BFF 404 | Start **streampulse-backend** compose (`:8081`), not Streamclone `:8090` |

## Production deploy (Cloudflare Pages)

**Supported path — local deploy of a prebuilt bundle:**

```bash
npm run pages:deploy:prod   # requires CLOUDFLARE_API_TOKEN (and optionally CLOUDFLARE_ACCOUNT_ID)
```

`pages:deploy:prod` builds locally with `VITE_BACKEND_URL=https://api.streampulse.stream`
(it **rejects** any non-prod backend), runs `check:backend-url` (fails the deploy if
`localhost`/`127.0.0.1`/`laptopworker` appears in the bundle or HTML shells), then
uploads the prebuilt `dist/` with `wrangler pages deploy`. The public site is
static + the hosted API (plus the pinned account relay below), so it works with
your local PC off and never depends on `localhost:5173`.

**Switch preflight (no switch without a live route).** Before a deploy that
turns on a build switch, run `npm run check:switch-routes` with the same env
the build will see (it reads the shell plus `.env.production`; `--mode <mode>`
and `--backend-url <url>` override). For each switch that is on, it GETs the
routes that switch calls on the backend and fails on a 404 or no answer;
same-origin account routes must also be listed in `public/_worker.js`. With
every switch off it prints `no switches on` and passes. It is read-only.

| Switch | Routes it needs |
|--------|-----------------|
| `VITE_PUBLIC_MOMENTS_FEED` (`on`/`1`) | `/v1/public/moments` |
| `VITE_PUBLIC_NATIVE_CLIPS` (`on`/`1`) | `/v1/public/clips` |
| `VITE_PUBLIC_MOMENT_PAGE` (`on`/`1`) | none to check; prints a note (it reads the public stream and recap routes the stream page already uses) |
| `VITE_PUBLIC_MOMENT_FEEDBACK` (`on`/`1`) | none the check can see; prints a note. Keep it off until the backend feedback flag, its migrations and the edge relay for ratings and comments are live, and confirm those by hand |
| `VITE_PUBLIC_CHANNEL_USUAL` (`on`/`1`) | none the check can probe; prints a note. Keep it off until the backend serves `/v1/portal/analytics/channels/<login>/usual`, and confirm that by hand |
| `VITE_TWITCH_SIGNIN` (`1`) | `/v1/account/auth/twitch/{start,complete}`, `/v1/account/identities/twitch/link`, `/v1/account/sessions/revoke-all` (relay) |
| `VITE_ACCOUNT_MOMENTS` (`1`) | `/v1/account/history/{list,forget,settings}`, `/v1/account/saves/{list,update}`, `/v1/account/{export,delete}` (relay) |
| `VITE_ACCOUNT_HEADER` (`1`) | `/v1/account/me` (relay) |
| `VITE_SUPPORTER_CHAT_BADGES` (`on`/`1`) | none the site calls; prints a note to check the backend flag by hand |

A new `VITE_` read in `src/` fails `scripts/check-switch-routes.test.mjs` until
it is added to the script's switch list (or its not-a-switch list).

**Edge freeze gate.** `pages:deploy:prod` runs `scripts/check-edge-freeze.mjs` on
`public/` before building and on the built `dist/` right before uploading. A
deploy is either worker-free or carries exactly one Pages Worker:
`public/_worker.js` (copied to `dist/`) whose SHA-256 matches the pin in
`edge-freeze-exception.json`, with `_routes.json` byte-for-byte equal to
`JSON.stringify(pinned routes)` plus a newline, before the pinned `expires` date
(00:00 UTC, at most 90 days out). `functions/`, any other `_worker*` entry, a
one-byte change, an expired pin, or a `wrangler.json` / `wrangler.jsonc` /
`wrangler.toml` / `.wrangler/deploy/config.json` in `streampulse-web/` or any
parent directory (wrangler would upload its bindings) fails the deploy.

The deploy also fetches `origin master` and requires HEAD to equal
`origin/master`, with every edge file (Worker, routes, pin, gate, deploy script,
Functions, wrangler config) byte-identical to it. With an admitted Worker it
requires `CLOUDFLARE_ACCOUNT_ID` (never printed) and the apex project name.
There is no environment override, and `ALLOW_DIRTY_PAGES_DEPLOY` never covers
these edge checks. Changing the Worker needs a new pin and a new edge-freeze
approval.

For this prepared relay change, `approval` must be exactly
`streampulse-sdlc@<40-lowercase-hex-commit>:docs/superpowers/specs/2026-10-01-cloudflare-edge-freeze-amendment-v2.md`.
The gate reads immutable Git objects in the canonical sibling SDLC checkout,
requires that commit to be an ancestor of local `origin/master`, and requires
the same document still to be current there. Its sole `edge-approval-json`
block must say `version: 2`, `status: "approved"`, and bind the exact Worker
SHA-256, routes and expiry. `PENDING OWNER`, arbitrary approval text, drafts,
unmerged commits, wrong origins, and mismatched bindings fail before any build
or upload. The SDLC check is read-only; the operator must refresh its canonical
remote-tracking branch during the separately approved publication workflow.
Git repository, object, namespace and configuration environment overrides are
rejected by variable name before any authority check; values are never read.
Only author/committer identity variables and the disabled pager are harmless.
The origin check reads exactly one raw local `remote.origin.url` with config
includes disabled, so `insteadOf` rewriting cannot disguise a foreign repo.
Local tests may use `assertEdgeFreezeStructural` to verify prepared source/build
shape, but that function grants no deployment approval. The production command
and the edge-check CLI always use the approval gate.

The Worker relays only the reviewed `/v1/account/*` and `/v1/billing/*` browser
routes to `https://api.streampulse.stream` and signs the visitor IP (edge
contract `pulse-edge-v1`). It needs the Pages secret binding
`PULSE_EDGE_SECRET` (at least 32 bytes, shared with the API, no leading or
trailing whitespace); without it every relayed request returns 503.

**Cloudflare Git builds:** packages resolve from in-repo `file:../packages/*`.
A single-repo clone is enough for package resolution after `npm run build:packages`.
Still prefer `npm run pages:deploy:prod` until Git-triggered builds are owner-approved.
Do **not** add Vercel.

## npm audit

High-severity findings must be fixed or explicitly dispositioned — see
[`docs/evidence/npm-audit-rpr6-2026-07.md`](../docs/evidence/npm-audit-rpr6-2026-07.md).
