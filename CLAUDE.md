# Streamclone Pulse — Claude Code

Chrome MV3 extension + StreamPulse portal. The StreamPulse backend is private and lives in a separate repo. Public `@streampulse/*` packages live in this repo under `packages/`. Public Streamclone (`../twitch-7tv-clone`) is the desktop watch stack only.

Run Claude Code from this repo (`streamclone-pulse`) for extension and portal work.

## This checkout owns

- Extension spec: [`docs/pulse-extension/`](docs/pulse-extension/)
- Portal guardrails: [`docs/website-portal/design.md`](docs/website-portal/design.md)
- Portal skills: `.cursor/skills/` (UX workflows)

## Read first

| Task | Doc |
|------|-----|
| Live coverage / backfill | [`docs/pulse-extension/live-coverage-requirements.md`](docs/pulse-extension/live-coverage-requirements.md) |
| Portal | [`docs/website-portal/design.md`](docs/website-portal/design.md) |
| Extension/portal router | [`AGENTS.md`](AGENTS.md) |

## Guardrails

Same as Cursor [`.cursor/rules/streamclone.mdc`](.cursor/rules/streamclone.mdc): no raw chat to clients, no client-side Pulse scoring, portal uses hosted API by default, **backend API changes go in the private backend repo**, not public Streamclone.

Local BFF debugging uses `:8081`, not Streamclone `:8090`.
