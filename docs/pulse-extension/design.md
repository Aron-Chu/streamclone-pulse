# Streamclone Pulse Extension — Design

Companion to [`requirements.md`](./requirements.md) (R1–R18). This is the extension's architecture document: repo strategy, data flow, the API it calls, edge cases, and performance.

**UI visuals:** [`figma-handoff.md`](./figma-handoff.md) and PNG exports in [`figma/`](./figma/) — use these for implementation parity (Codex-friendly; no Figma MCP required).

**Scope of the MVP:** a Twitch-native overlay (Chrome MV3) that reads Pulse from the StreamPulse API (hosted default `https://api.streampulse.stream`; local dev opt-in `http://localhost:8081`). Backend stays the source of truth. The extension is thin: detect channel → ask to track → render Pulse → jump/save moments → recap on end. New product features (Moment memory R10, per-signal lanes R11, session recap R12) live in **core Pulse**, surfaced first in the extension.

---

## 1. Repo strategy — do we need a new repo?

**Decision (as shipped):** separate repo for the extension; the backend API lives in a private repo (not the public Streamclone main repo); share logic through a published package.

| Option | Verdict |
|--------|---------|
| Add the extension as a folder in `streamclone` (`apps/chrome-extension`) | Tightest sharing initially, but bloats the main repo's CI with a JS build target, and couples the extension's fast release cadence to backend releases. Rejected. |
| **Separate repo `streamclone-pulse` + private backend API + shared `@streampulse/pulse-core` package** | **Chosen (current).** Independent CI, store-release cadence, and permissions. Shared scoring/formatting logic is consumed as a versioned package, not copy-paste. The backend API is private, not part of public Streamclone. |
| Separate repo, copy-paste the helpers | Fast today, drift tomorrow. The whole point of R3.2/R11.3 is parity with the web app. Rejected. |

### How the shared code is shared

**Current (RPR-6 source ownership):** `pulse-core`, `pulse-charts`, and `analytics-console` live as **Pulse-owned public in-repo workspaces** under `streamclone-pulse/packages/` (Apache-2.0 + NOTICE). The private backend no longer owns these packages. **Package-distribution acceptance is complete.** Do not claim npm publish or RPR-3/4/5 activation.

```
streamclone-pulse (this repo — owns public client packages)
  packages/pulse-core/         # @streampulse/pulse-core
  packages/pulse-charts/       # @streampulse/pulse-charts
  packages/analytics-console/  # @streampulse/analytics-console
  package.json / streampulse-web/package.json  # workspace consumers
  src/...                      # extension
  streampulse-web/             # portal
```

- **`pulse-ui`** (React components) may remain extension-local or extract later; do not block public package cutover on it.
- Clean-clone builds must not require sibling private checkouts or private package tokens (RPR gate).

**Net:** this repo owns the extension, portal UI, and (target) public client packages; the private backend owns the API; public Streamclone (`twitch-7tv-clone`) is watch-only after boundary split.

---

## 2. System architecture

The extension requests [per-minute counts and coverage](live-coverage-requirements.md) through its service worker.

## 3. Backend ↔ extension interaction (the part to get right)

### Transport & origin rules

| Concern | Local dev opt-in | Hosted (default) |
|---------|-----------------|------------------|
| Backend URL | http://localhost:8081 — local backend (mixed-content **exempt** for localhost) | https://api.streampulse.stream (**TLS required** — see §7) |
| Caller origin | `chrome-extension://<id>` | same |
| CORS | `Access-Control-Allow-Origin: *` is fine because extension currently sends **no credentials** | If device tokens go in `Authorization` header (not cookies), `*` still works. If ever cookie-based, must echo the specific origin + `Allow-Credentials: true`. |
| Preflight | `OPTIONS` returns 204 | same |

> **Hard constraint:** Chrome blocks fetching `http://` (non-localhost) from the extension's secure context. A public/hosted extension therefore **cannot** point at a bare IP-only HTTP endpoint — it needs HTTPS + a domain (e.g. `api.streampulse.stream`).

### Request lifecycle

1. Content script detects `login` (R1) → `sendMessage({type:'TRACK', login})`.
2. Worker debounces + de-dupes (R2.2), calls `POST /v1/analytics/channels/{login}/watch`, then starts a poll loop for `GET /v1/extension/pulse/channels/{login}` at the configured interval (R5.2).
3. Worker caches each successful payload in `chrome.storage.session` keyed by login (R5.3); answers overlay (re)mounts from cache instantly, then refreshes.
4. Overlay renders via `pulse-core` (R3.2). Save Moment → `POST /v1/pulse/bookmarks` (R10). Stream end (`isLive:false`) → fetch `/recap` and swap header (R12).

### Auth model

- **Local (non-hosted):** beta key optional; local stacks intentionally allow watch without a key for developer convenience.
- **Hosted default:** read-only Pulse requests may use the guest path, while Protect/watchlist writes require an enrolled device principal. The extension sends `X-Streamclone-Beta-Key` only once to `POST /v1/extension/auth/device`; it discards the key and stores the returned opaque bearer token locally in trusted extension contexts. Subsequent device-token requests are sent only to the canonical hosted API origin.
- Bookmarks/watchlists are principal-scoped to the enrolled device. No Twitch OAuth is required for read/track or Protect enrollment; OAuth would only be needed later for "your followed channels".
- See [`../streampulse-sdlc/docs/guardrail-policy.md`](../../../streampulse-sdlc/docs/guardrail-policy.md) for honesty notes vs aspirational prose.

---

## 4. Folder structure (extension repo)

```text
streamclone-pulse/
  manifest.json                 # MV3
  src/
    background/
      service-worker.ts         # message router, poll scheduler, cache, backoff
      api.ts                    # typed BFF/bookmarks/recap client (wraps pulse-core/apiClient)
      tracking.ts               # per-login dedupe + TTL
    content/
      mount.ts                  # SPA-nav watcher, Shadow DOM host, single-instance guard
      twitch.ts                 # login/VOD/live detection, <video> handle, seek
      bridge.ts                 # sendMessage wrappers + typed responses
    ui/                         # consumes @streampulse/pulse-ui (or local until extracted)
      Overlay.tsx               # collapsed / mini / expanded modes (R4)
      SignalLanes.tsx           # R11
      SavedMoments.tsx          # R10
      StreamRecap.tsx           # R12
      states/                   # warming / offline / error (R8)
    popup/                      # toolbar action (status + open overlay)
    options/                    # settings (R6): backend URL, interval, placement, auto-track
    shared/
      messages.ts               # discriminated-union message contracts
      storage.ts                # typed chrome.storage wrappers
  tests/                        # vitest + @testing-library, playwright e2e on a Twitch fixture
  .github/workflows/ci.yml      # typecheck, test, build, zip artifact
```

Backend changes live in the private backend repo (not public Streamclone).

---

## 6. API design

The API returns JSON with camelCase fields.

### 6.1 BFF — `GET /v1/extension/pulse/channels/{login}`
Single compact payload (see `requirements.md` for the full shape): `isLive`, `tracking`, `streamId`, `vodId`, `currentOffsetSeconds`, `rollups[]`, `lanes{composite,chat,seventv,viewers?,keywords?}`, `peaks[]` (each with `dominantSignal`), `recap` (null while live).
- 404 if non-channel; `tracking:false` + warming state if `< 5` completed rollups (R8.2).

### 6.2 Health — `GET /v1/extension/health`
`{ ok, version, time, hostedMode, helixEnabled, viewerSampling }`. The
`viewerSampling` object is aggregate-only and may be absent on older backends;
when present it reports `enabled`, `owner`, `lastAttemptAt`, `lastSampleAt`,
`lastSampleAgeSeconds`, `streamsWritten`, `lastResult`, and
`consecutiveFailures`. The worker uses this to distinguish an old backend,
disabled sampling, warming/no-live-stream state, and sampler failure instead of
inferring viewer coverage from Helix availability alone. `hostedMode` is
reported separately so a configuration drift (for example, the public API
running in local mode) is visible. No channel names, credentials, or raw chat
are exposed. Used by the worker to validate the configured backend URL and
drive the "Can't reach Streamclone" state (R8.1).

### 6.3 Bookmarks — R10

Bookmarks need a linked account. The extension sends the account access token
as `Authorization: Bearer <token>`. The backend checks device expiry, revocation,
refresh and account deletion on each request. Account bearers are used only for
bookmark routes, not Protect/watchlists.

Legacy device, beta and guest bookmarks are not imported or reassigned. The
extension bookmark transport now requires the linked account and never falls
back to its legacy Protect credential after disconnect. Account access/refresh
tokens remain in worker-private IndexedDB, travel only to the exact hosted API
with cookies omitted and redirects rejected, and share one serialized refresh
queue with account operations. An uncertain refresh requires relinking; writes
are not automatically replayed. A token-free `pulseAccountRevision` invalidates
open library and overlay caches. Local history and notes remain device-local,
scoped by backend and account; reconnecting the same account restores that local
namespace, but reinstall recovery restores only server bookmarks.

Portal `/analytics/moments` discovery saves remain separate from these extension
server bookmarks. Billing/supporter entitlement is not a bookmark access gate.

| Method | Path | Body / Query | Notes |
|--------|------|--------------|-------|
| GET | `/v1/pulse/bookmarks` | `?login=&streamId=&vodId=&limit=50&cursor=` | `{items,nextCursor?}`; opaque continuation bound to owner and filters. Credential-scoped when hosted. |
| POST | `/v1/pulse/bookmarks` | `{streamId,vodId,offsetSeconds,label,notes,score,source}` | Returns created record w/ `id`. Server stamps `created_at`. |
| PATCH | `/v1/pulse/bookmarks/{id}` | `{label?,notes?}` | 404 if not owner. |
| DELETE | `/v1/pulse/bookmarks/{id}` | — | Idempotent 204. |

Hosted bookmark routes reject requests without a valid credential. Responses
use `Cache-Control: private, no-store`. Writes take one JSON document; labels
and notes have size limits. A PATCH outside your bookmarks returns 404; DELETE
returns 204 whether the bookmark is missing or not yours.

List cursors are opaque and versioned (not authorization tokens). Preserve them
verbatim and reset pagination when filters change. Extension `LIST_BOOKMARKS`
accepts optional `limit` 1–100 and `cursor`; worker `BOOKMARKS` retains
`nextCursor`. The client validates bounded pages and shows errors instead of a
false empty result. This is page retrieval, not a completed Library/export/sync
adapter.

### 6.4 Recap — `GET /v1/pulse/streams/{streamID}/recap` — R12
Returns cached payload (top 10 moments, top emotes, biggest chat spike, funniest burst, clip candidates, totals, peak chat/min). 425/“not ready” shape while a stream is still live; compute-on-miss after end.

### 6.5 Later (hosted)
`POST /v1/extension/auth/device`, `POST /v1/extension/auth/device/rotate`, `DELETE /v1/extension/auth/device`, and `GET /v1/extension/me` are the hosted Protect device contract. The extension does not send device tokens to local/custom origins.

---

## 8. Edge cases & error handling

| Case | Behavior |
|------|----------|
| Twitch SPA navigation (no reload) | Re-detect debounced; update overlay in place; never double-mount (R1.1/R1.4). |
| Twitch DOM/class changes | Resilient selectors + fallback dock; overlay degrades to a floating panel rather than crashing. |
| Backend down / wrong URL | Health probe fails → actionable "Can't reach StreamPulse at <url>" with Retry + Open settings (R8.1). Never zeroed charts. |
| `< 5` completed rollups | Warming state with progress, not an empty Top Moments shown as final (R8.2). |
| Live seek outside DVR buffer | `Replay after VOD` / `Open in Streamclone`; never promise "jump anywhere live" (R7.3/R7.4). |
| VOD not yet resolved | Bookmark/peak keeps `offsetSeconds`; jump resolves once `vodId` exists (R10.5). |
| Optional lane unavailable (viewers/keywords) | Lane hidden, not zero-filled (R11.2). |
| Service worker eviction (MV3) | Re-hydrate poll state + cache from `chrome.storage` on cold start (R5.3). |
| Duplicate requests from multiple tabs | The service worker combines requests for the same channel. |
| Mixed content (hosted http) | Worker validates backend URL is `https` (or localhost) and surfaces a config error instead of silent fetch failure. |
| CORS preflight | `OPTIONS` returns 204. |
| Stream ends mid-session | Swap to recap header; fetch `/recap`; allow Save Moment on recap rows (R12). |

---

## 9. Performance notes

- **Tab-scoped recent polling (R14 landed).** Content scripts own the live poll controller; the service worker brokers fetches, caches, and coalesces via `pulseGetCoordinator`. Default interval remains ~30s with jitter; configurable 15/30/60s (R6.2). WebSockets are a later optimization.
- **Activation-scoped Full (R14 landed).** After recent data establishes a stable stream/VOD identity, the client may make one full-history request for that activation and switch to Full only after validated data arrives. Failed requests expose an explicit retry. Recurring polling remains recent, and missing coverage stays visible rather than being synthesized. Chart preference migration v2 maps legacy values (including Full) once to `60m`; post-v2 user range selection persists.
- **Payload size.** Cap `rollups`/`lanes` to a rolling window (e.g. last 60 completed minutes) so the payload stays a few KB; peaks ≤ 10 (existing gating).
- **Lanes are precomputed server-side** (normalized 0–100) so the extension does zero scoring math (R11.3).
- **Render cost.** Shadow DOM + compact lanes; avoid re-render on every poll — diff by `currentOffsetSeconds`.
- **Cold cache / revalidate:** extension-side single-flight and soft stale refresh landed under RPR-1.
- **Telemetry isolation (planned R15).** Extension diagnostics and product analytics are planned as separate, versioned, default-off consents. No durable install/session ID. Server-generated correlation IDs are planned and must not be sent to product-analytics vendors. Portal error monitoring via `VITE_SENTRY_DSN` is a separate, existing website path — not extension consent.

---

## 10. Open decisions (resolve during RPR)

- npm trusted publishing + provenance only after Pulse is public and owner-authorized (Phase 6/7).
- Full account identity and multi-tenant UX remain deferred. Optional hosted Protect device enrollment is implemented for the beta path; the one-time beta key is ephemeral and the resulting device token is local-only.
- Whether the recap is cached or computed on demand — default: on demand first.
- GitHub Actions billing must be healthy before remote CI can gate publication (do not flip visibility for free minutes).
