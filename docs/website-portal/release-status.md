# StreamPulse release status

December 2 source in development: **0.3.0** (pick the top of the live panel,
Arrange, My Moments in the panel, chat effects, smoother charts). Manifests,
root package/lock metadata and the current release-notes entry read `0.3.0`.
Its notes are `unreleased` with no `releasedAt`, so store packaging fails
closed. Nothing is packaged, uploaded or submitted, and no release date is
set. The 0.2.8 checkpoint below is the last one sent to a store.

November 16 source candidate: **0.2.8**, a Firefox desktop-only correction
that retains Firefox 140 ESR support and includes the React build hardening.
The release notes are dated November 16 for packaging. Store approval is
separate. Existing Chrome and Edge 0.2.7 submissions and the v0.2.7 tag
remain unchanged; this release is intended for Firefox only.

Earlier checkpoints below are historical.

Source-candidate checkpoint updated: 2026-10-31 (unreleased 0.2.7 recovery/withdrawal candidate).
Older dated hosted observations below remain historical; current production
and store checks require their own evidence.

## Published Chrome Web Store (live)

| Field | Value |
|-------|-------|
| Listing | https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg |
| Extension ID | `nifgoonpcgmdhiffcpmhndjgkgahnelg` |
| Hosted API | https://api.streampulse.stream |

Website install CTAs use `streampulse-web/src/lib/publicSiteConfig.ts` only.
**Manual account gate (open):** confirm the publisher-dashboard version (the
public listing reported `0.1.1` on 2026-09-20 and `0.2.1` on 2026-09-24) and
change the dashboard Support URL to `https://streampulse.stream/support/` before
any new upload. The public listing was observed linking Support to Twitch on
both dates. Public-page and source checks are not publisher-dashboard evidence;
this repository does not claim the configured field has changed.

**Published 0.2.1 source revision: unverified.** No commit or tag in this
repository sets 0.2.1 and no attested 0.2.x artifact exists, so no commit or
local ZIP may be described as the published package. The next upload needs a
higher version, chosen only after the dashboard version and candidate scope are
confirmed.

## v0.2.7 draft source target

Extension notes stay unreleased until the packaging commit sets the submission
date. This does not claim store publication or reverify the older
portal/deployment status below. 0.2.5 was never published by any store.

The `0.1.3` reliability candidate was never uploaded; its records remain
historical provenance and are not rewritten.

| Field | Value |
|-------|-------|
| Extension source version | `0.2.7` across the extension manifest, root package metadata, release manifests, and root lock metadata; notes unreleased until the packaging commit, owner acceptance and publication still pending |
| Portal package version | `0.1.3`; this internal package version is independent of the CWS extension candidate |
| Default chart range | **Full stream** (`defaultChartWindowMigratedToFullV3`); the old `60m` default is historical |
| Content bundle budget | **Open** — see the bundle-budget gate; must pass before upload |
| Store upload / tag / release artifacts | **Not claimed** — requires separate owner authorization |
| Hosted migration `100000` + dark deploy | **Not claimed** — Stop Gate A only |

This document does **not** claim repository merge completion of all hardening PRs,
portal GA, Cloudflare Access apply, soak completion, capacity raise, or marketing blast readiness.

## Current posture (do not over-claim)

| Track | Decision | Notes |
|-------|----------|-------|
| Public site + analytics | **SOURCE GREEN / LIVE RECHECK OPEN** | Source tests cover the analytics hub, CWS CTA, Privacy, Support, robots, and sitemap. A current hosted route smoke must be recorded separately. |
| `moments-readiness` | **BLOCKED** | Mocked checks alone cannot verify historical rankings. |
| Portal GA | **HOLD** | CSP/HSTS/CWV + Access + soak remain |
| Extension / Chrome Web Store | **LIVE LISTING / v0.2.7 CANDIDATE HOLD** | The last recorded public Chrome version was 0.2.6 on October 29. Draft manifests read `0.2.7`; candidate acceptance and upload remain open. Owner must verify the publisher-dashboard version, Support URL and trader details. |

The first ranked Moments contract uses measured chat volume among selected
moments on verified retained completed UTC days. Relative/Top remains hidden
until separately calibrated, and the existing Pulse Explorer route stays until
its replacement works. This product decision does not pass the real-data or
hosted activation gates.

## What this source target closes (application-owned)

The source contract includes the following. Re-run the commands recorded below
on the chosen release SHA before treating any item as release evidence:

- Landing / hub honesty: no client-invented Pulse / moment scores from `magnitude`, chat+emote formulas, or demo intensity labeled as scoring truth
- Current route contract: `/analytics` is the d3-v5 hub (the Command Center and its Live Wire are removed);
  `/analytics/moments` is the canonical Moments workspace. Pulse Explorer was
  retired on 2026-10-16: `/analytics/explore` redirects to Moments and
  `/analytics/explore/{id}` to the stream page that id names. `/setup` and
  `/login` redirect to `/analytics`.
- Vitest upgraded to **3.2.7** (root + `streampulse-web`) for GHSA-5xrq-8626-4rwp
- Public clip `analyticsHref` / `vodHref` sanitization (omit invalid; never rewrite)
- Extension runtime message parsing + emote-image HTTPS/host/MIME/size/timeout hardening
- Privacy contact source updated to `privacy@streampulse.stream`; public Privacy and Support routes verified
- Canonical Peak branding on landing, analytics, shared public navigation, and favicon; desktop + 390px browser captures verified
- Release-proof workflow now requires an exact tag dispatch context; no final 0.2.1 ZIP
  attestation or store upload is claimed by this source status.

## Explicitly still open

- Operator: change the live CWS Support URL to `https://streampulse.stream/support/`
- Repository/CI: choose a release SHA and record all required local gates plus an executed green remote CI run on that same SHA
- Manual: run a real unpacked extension smoke on Twitch for the release SHA; automated mocked coverage is not live evidence
- Real Chrome optional-permission gesture for localhost BFF (manual / post-install)
- Hosted: record current portal route smoke for `/analytics`,
  `/analytics/moments`, `/support/`, and `/privacy/`; source tests do not prove
  the deployed Pages version
- Hosted: publish `/supporter`, `/terms`, and `/refunds` before an extension
  release that links to them; verify `/v1/billing/supporter` is no longer 404
- Moments: pass the local real-data reconciliation gate and verify indexed
  retention, ranked volume responses, indexer catch-up capacity under hosted
  contention, and release flags against a chosen backend release before
  changing `moments-readiness` from **BLOCKED**
- Billing/email: record live Stripe checkout/portal/webhook reconciliation and
  Resend delivery evidence before enabling or advertising paid signup. Also
  document the live-mode Stripe Tax registration decision and a representative
  checkout tax result.
  Source and mocked tests alone do not establish either service is operational.

## Verification commands (chosen release SHA)

Extension / root:

```bash
npm ci
npm run typecheck
npm test
npm run build
node --check scripts/zip-dist.mjs
node --check scripts/validate-extension-package.mjs
npm run package:cws
npm run validate:package:cws
npm audit --omit=dev
npm audit
```

Portal (`streampulse-web/`):

```bash
cd streampulse-web
npm ci
npm run typecheck
npm run check:analytics-overlap
npx vitest run --config vitest.config.ts tests/routes.test.tsx tests/auth.test.tsx
npm test
npm run build
npm audit --omit=dev
npm audit
```

## Checklist pointers

- CWS: [`../pulse-extension/chrome-web-store-review-checklist.md`](../pulse-extension/chrome-web-store-review-checklist.md)
- Legacy IDs: [`../pulse-extension/legacy-identifiers.md`](../pulse-extension/legacy-identifiers.md)
