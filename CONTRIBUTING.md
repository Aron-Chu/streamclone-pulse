# Contributing to StreamPulse

[StreamPulse](https://github.com/Aron-Chu/streamclone-pulse) is a public project.
Forks and pull requests are welcome. For help using the extension, see [Support](SUPPORT.md).

The browser stores offer [0.3.0](https://github.com/Aron-Chu/streamclone-pulse/releases/tag/v0.3.0).
Version 0.3.1 is a local candidate. Include your browser, version, installation
source and commit if known when reporting a problem. A feature in source can
still depend on a disabled flag or a separate service rollout.

## Scope

| In this repo | Elsewhere |
|--------------|-----------|
| Extension (`src/`), portal (`streampulse-web/`), public docs/contracts | StreamPulse BFF / ingest → private **streampulse-backend** |
| Packaging, CI, store listing drafts | Hosted deploy / secrets → private **streampulse-ops** |
| In-repo `@streampulse/*` packages under `packages/*` (RPR-6) | Desktop Twitch replica → separate private project |

Read [`AGENTS.md`](AGENTS.md) and [`docs/pulse-extension/contracts/README.md`](docs/pulse-extension/contracts/README.md) before changing diagnostics, support, or analytics surfaces.

## Setup

Use Node.js 22.x (22.12 or later) and npm.

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm ci --ignore-scripts
npm run build:packages
npm run typecheck
npm test
npm run build
```

`@streampulse/pulse-core`, `@streampulse/pulse-charts`, and
`@streampulse/analytics-console` resolve from **in-repo** `packages/*`
(`file:packages/*` / portal `file:../packages/*`). No sibling private checkout
or private package token is required for a clean clone build (RPR-6 complete).

To run the portal locally, start in the repository root.

```bash
cd streampulse-web
npm ci --ignore-scripts
npm run dev
```

Portal defaults to the hosted API (`https://api.streampulse.stream`). See [`docs/website-portal/local-dev-runbook.md`](docs/website-portal/local-dev-runbook.md).

## Before you push

```bash
npm run typecheck
npm test
npm run build
```

When you touch packaging or store targets, also run the relevant
`npm run validate:package*` / `package:*` scripts.

Open a pull request, resolve review conversations and wait for the required
`CI` check on the latest commit. See
[`docs/pulse-extension/ruleset-recovery.md`](docs/pulse-extension/ruleset-recovery.md)
(owner recovery only).

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`.

Author commits as **Aron-Chu** `<aroncloudchu@gmail.com>`. Do not add agent
`Co-authored-by` trailers.

## Secrets and privacy

- Never commit `.env`, tokens, DSNs, OAuth material, or production topology.
- Do not paste exploit details, raw chat, or credential-shaped strings into issues or PRs.
- Security reports: GitHub Private Vulnerability Reporting ([`SECURITY.md`](SECURITY.md)).
- Privacy / legal: `privacy@streampulse.stream` ([`SUPPORT.md`](SUPPORT.md)).

## More

- Tasks / release gates: [`docs/pulse-extension/tasks.md`](docs/pulse-extension/tasks.md)
- Reliability program: [`docs/pulse-extension/reliability-public-release-plan.md`](docs/pulse-extension/reliability-public-release-plan.md)
- Public cutover evidence: [`docs/evidence/RPR-7-9-public-cutover-20260726.md`](docs/evidence/RPR-7-9-public-cutover-20260726.md)
- Code of conduct: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
