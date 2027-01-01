---
status: canonical
owner: streamclone-pulse
last_verified_commit: 67835af7d6e138bf35806598b59d9f269a9b7207
verification_scope: working-tree
source_paths:
  - ../streampulse-sdlc/boundary.json
---

# Agent guide — Streamclone Pulse extension

Chrome MV3 extension + StreamPulse portal. The StreamPulse backend is private and lives in a separate repo. Public client packages (`@streampulse/*`) are **Pulse-owned** under `packages/` in this repo. Public **Streamclone** (`../twitch-7tv-clone`) is the desktop Twitch replica only — not the extension/portal API source.

**Cross-repo index:** [`../streampulse-sdlc/AGENTS.md`](../streampulse-sdlc/AGENTS.md) · workspace: [`../streampulse-sdlc/streampulse-sdlc.code-workspace`](../streampulse-sdlc/streampulse-sdlc.code-workspace).

## Cursor vs generic agents

| Layer | Path | Role |
|-------|------|------|
| **This file** | `AGENTS.md` | Repo router — requirements, commands, cross-repo wiring (works in Cursor, Codex, etc.) |
| **Cursor rules** | `.cursor/rules/streamclone.mdc` | Always-on Pulse/StreamPulse guardrails |
| **Cursor skills** | `.cursor/skills/*/` | Reusable workflows (`coverage-triage`, `streamclone-task-runner`, …) |
| **Cursor subagents** | `.cursor/agents/` | Reviewers: frontend-ux here; the backend and ops reviewers point to private repos |
| **Cursor hooks** | `.cursor/hooks.json` | Lightweight lint/secret guards — not full test suites |

Do not duplicate guardrails across `AGENTS.md` and `.cursor/rules/`; keep product truth in docs, routing here, Cursor-specific behavior under `.cursor/`.

## Read first (this repo)

| Task | Doc |
|------|-----|
| **Live coverage / VOD backfill / Protect** | [`docs/pulse-extension/live-coverage-requirements.md`](docs/pulse-extension/live-coverage-requirements.md) |
| Requirements R1–R12 | [`docs/pulse-extension/requirements.md`](docs/pulse-extension/requirements.md) |
| Extension architecture | [`docs/pulse-extension/design.md`](docs/pulse-extension/design.md) |
| Open tasks | [GitHub issues](https://github.com/Aron-Chu/streamclone-pulse/issues) |
| **Figma UI (PNG + node IDs)** | [`docs/pulse-extension/figma-handoff.md`](docs/pulse-extension/figma-handoff.md) + [`figma/`](docs/pulse-extension/figma/) |
| Repo wiring | [`docs/CONTEXT.md`](docs/CONTEXT.md) |
| **Pulse-owned packages** | `packages/{pulse-core,pulse-charts,analytics-console}` |
| **Hosted API health** | `curl https://api.streampulse.stream/v1/extension/health` |
| **Portal local dev (hosted-first)** | [`docs/website-portal/local-dev-runbook.md`](docs/website-portal/local-dev-runbook.md) — main `streamclone-pulse` checkout (`master`) |
| Post-hub merge checkout map | [`docs/contributing-wip-split.md`](docs/contributing-wip-split.md) |
| Extension code | `src/` |

## StreamPulse website / portal task router

For StreamPulse public website and portal work (the `streampulse.stream` site, **not** the extension overlay):

0. **Checkout:** main `streamclone-pulse` on `master` (hub worktree retired after [PR #25](https://github.com/Aron-Chu/streamclone-pulse/pull/25)). See [`docs/contributing-wip-split.md`](docs/contributing-wip-split.md).
1. Read [`docs/website-portal/design.md`](docs/website-portal/design.md) for architecture and implementation constraints.
2. Read [`docs/website-portal/analytics-command-center-layout.md`](docs/website-portal/analytics-command-center-layout.md) for hub landing section order, Pulse Moments side-by-side layout, chart rail inspector, and layout anti-regressions (2026-07).
3. Take open work from [GitHub issues](https://github.com/Aron-Chu/streamclone-pulse/issues).

Hard guardrails:

- Do not store chat or analytics data in the portal's own storage; it holds user state only.
- Do not expose admin tools publicly.
- Do not require Twitch OAuth for MVP.
- Do not invent a second client scoring engine (pulse-core display fallbacks OK — see `../streampulse-sdlc/docs/guardrail-policy.md`).
- Do not make the **default** live poll `?window=full` (user chart action only).
- Keep requests to start channel tracking restricted to authorized users.
- Use backend peaks, coverage, sync, and backfill states as the source of truth.
- Portal analytics must be sanitized **server-side** (`/v1/portal/analytics/*`), not by client-only stripping.
- **One UI stack per surface** — delete or gate old analytics mounts before adding new ones. Run `cd streampulse-web && npm run check:analytics-overlap` before deploy (also in `build` / `pages:deploy:prod`). See [`.cursor/rules/analytics-no-duplicate-stack.mdc`](.cursor/rules/analytics-no-duplicate-stack.mdc).

## Context modes (one repo, two products)

| Mode | Scope | Default workspace |
|------|-------|-------------------|
| **Extension** | `src/`, `docs/pulse-extension/`, MV3 build/test | sibling `streamclone-pulse` |
| **Portal / web** | `streampulse-web/`, `docs/website-portal/` | Main `streamclone-pulse` checkout; do not load extension service-worker context unless API contract work. Landing showcase may import extension UI via Vite `@pulse-ext/ui` → `src/ui` (chrome shims only). |

Cross-repo layout: [`docs/CONTEXT.md`](docs/CONTEXT.md).

## UI mockups

Use OpenUI to make local mockups for new extension and portal designs.
Start with the current component and approved design references. Compare
narrow and wide layouts, keyboard focus, reduced motion and failure states
with synthetic data. Verify the real build and size limits separately.
Keep design tools out of runtime dependencies.

## Rules

- **Content scripts:** `chrome.runtime.sendMessage` only — no `fetch`.
- **Service worker:** all HTTP to StreamPulse backend (`/v1/extension/*`, `/v1/analytics/.../watch`).
- **Extension** default backend: `https://api.streampulse.stream` (hosted). Local BFF override → **streampulse-backend** compose (e.g. `http://localhost:8081`), not Streamclone `:8090`.
- **StreamPulse portal** (`streampulse-web`): hosted API by default (`https://api.streampulse.stream`); `npm run dev:local` for explicit local backend only. See [`docs/website-portal/local-dev-runbook.md`](docs/website-portal/local-dev-runbook.md) before starting Vite (restart after branch switch; `npm install` for `@streampulse/*` links).
- New backend APIs go in the private backend repo, not here or in public Streamclone.
- Clip editing and rendering live in a separate private service. Do not add new features to Streamclone `/v1/clipper` or `/studio`.
- **CHAT/PULSE sidebar chrome is always on** when Twitch chat layout is present on channel pages. **`chatClosedPulseDockEnabled`** (default false) is the only opt-in for the bottom-right floating dock when chat is closed.
- **Public ops boundary:** never commit host IPs, SSH paths/key names, operator runbooks, or production env file paths to this repo — private **streampulse-ops** only. See [`.cursor/rules/public-repo-boundary.mdc`](.cursor/rules/public-repo-boundary.mdc).

## Commits (agents)

**Aron-Chu only.** Commit only when explicitly requested. Before pushing, verify the author is `Aron-Chu <aroncloudchu@gmail.com>` and the message has no `Co-authored-by:` trailer. If attribution is wrong, stop and report the exact commit. Rewrite history or force-push only when the user explicitly requests that action; never change global Git config.

## Commands

```bash
npm run build      # dist/ for Load unpacked (run after EVERY source change)
npm run dev        # vite build --watch — rebuilds dist/ on save (Chrome still needs a manual reload)
npm run typecheck
npm test
```

### Agents: always rebuild after editing extension code

After **any** change under `src/`, `vite.config.ts`, or `manifest.json`:

1. Run **`npm test`** when you touched logic covered by tests.
2. Run **`npm run build`** — **required** before telling the user to reload; `dist/` is gitignored and Chrome loads the last build, not your working tree.
3. Remind the user: `chrome://extensions` → **Reload** extension, then **hard-refresh** the Twitch tab.

Skipping `npm run build` makes fixes look broken (stale `dist/content/twitch.js`).

### Always rebuild before loading (avoid stale-bundle regressions)

- `dist/` is a **build artifact** (gitignored). It reflects **whatever branch / working tree you last built from**, not your current checkout.
- After **any** extension source change — and especially after **switching branches or applying a stash** — run `npm run build` before loading. Skipping this loads a stale bundle from another branch and looks like the extension "reverted" to an old version.
- Chrome does **not** hot-reload an unpacked extension when `dist/` changes on disk. To actually see a new build:
  1. `chrome://extensions` → **Reload** the Streamclone Pulse extension
  2. Hard-refresh the Twitch tab
- `npm run dev` (`vite build --watch`) rebuilds `dist/` automatically on save but still requires the manual Chrome reload above.

Local StreamPulse backend (maintainers only): `curl http://localhost:8081/v1/extension/health`. Streamclone `:8090` is watch-only — not extension/portal BFF.
