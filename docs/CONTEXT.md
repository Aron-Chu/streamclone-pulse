# Context — Streamclone Pulse

Single checkout after [PR #25](https://github.com/Aron-Chu/streamclone-pulse/pull/25)
(`wip/hub-landing` merged). Extension and portal both live in `streamclone-pulse`.

| Piece | Location |
|-------|----------|
| Extension source + spec | `src/`, `docs/pulse-extension/` |
| Command Center portal | `streampulse-web/` on `master` (or feature branch) |
| **Figma UI (PNG exports)** | `docs/pulse-extension/figma/` + `figma-handoff.md` |
| Shared TS packages (**Pulse-owned**, RPR-6) | this repo `packages/{pulse-core,pulse-charts,analytics-console}` |
| Backend API | private repo |
| Extension local BFF (dev opt-in) | `http://localhost:8081` (maintainers only) |
| StreamPulse portal (`streampulse-web`) | `https://api.streampulse.stream` (dev default); `npm run dev:local` → local backend opt-in |
| Landing extension showcase | Vite alias `@pulse-ext/ui` → this repo `src/ui` + `extensionUiShimsPlugin` (chrome/storage/bridge stubs) |
| Public Streamclone (watch only) | `http://localhost:8090` — directory/HLS/chat/emotes; **not** extension/portal BFF after split |
| Hosted production deploy | private repo |
| Clip Studio | separate private service |
| Multi-repo agent index | [`../../streampulse-sdlc/AGENTS.md`](../../streampulse-sdlc/AGENTS.md) |
| Multi-root workspace | [`../../streampulse-sdlc/streampulse-sdlc.code-workspace`](../../streampulse-sdlc/streampulse-sdlc.code-workspace) |

**Hosted API identity:** Probe `GET https://api.streampulse.stream/v1/extension/health` for live version.

**Polling / consent (R14–R15):** Content scripts own tab-scoped recent polling; the service worker brokers, caches, and coalesces. Full history is explicit-user-action only. Extension diagnostics and product analytics use separate versioned default-off consents. **Implementation complete; activation pending** — do not claim active. Support form + Turnstile acceptance repair continues (R16). Store manifests must omit localhost; only development manifests may include `localhost:8081` (R18).

**Portal error monitoring (current):** when `VITE_SENTRY_DSN` is set at website build time, the portal may initialize sanitized browser error reporting. That path is website-only and is not an extension SDK.

**Visibility:** `streamclone-pulse` is public (Apache-2.0). The backend, hosted ops, clip service and agent control plane are private.

**Contacts:** verified public mailbox is **`privacy@streampulse.stream` only**.

Edit extension and portal in this checkout. Public Streamclone
`docs/pulse-extension/` holds redirect stubs only until deleted.

Extension and portal analytics work does not need the clip service running.

Checkout map: [`docs/contributing-wip-split.md`](contributing-wip-split.md).
Portal runbook: [`docs/website-portal/local-dev-runbook.md`](website-portal/local-dev-runbook.md).
