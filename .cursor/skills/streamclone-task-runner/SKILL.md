---
name: streamclone-task-runner
description: Pick up StreamPulse portal or extension work from a GitHub issue and check it before calling it done. Use when implementing portal or extension tasks.
---

# Streamclone task runner

## Read first

1. The task's [GitHub issue](https://github.com/Aron-Chu/streamclone-pulse/issues) — what done looks like and how to test it
2. [website-portal/design.md](https://github.com/Aron-Chu/streamclone-pulse/blob/master/docs/website-portal/design.md) — do not re-decide architecture here
3. [website-portal/analytics-command-center-layout.md](https://github.com/Aron-Chu/streamclone-pulse/blob/master/docs/website-portal/analytics-command-center-layout.md) — hub landing layout, Pulse Moments + chart rail inspector, range/bucket streamer footers (2026-07)
4. [website-portal/local-dev-runbook.md](https://github.com/Aron-Chu/streamclone-pulse/blob/master/docs/website-portal/local-dev-runbook.md) — hosted-first portal dev preflight

## Workflow

1. Pick a task that nothing else blocks.
2. Change only the files the task needs.
3. Check what done looks like, and run its tests, literally.
4. Call it done only after they pass — never for partial work.
5. If blocked, say what blocks it on the issue.

## Cross-repo routing

| Area | Repo |
|------|------|
| Portal UI, extension | streamclone-pulse |
| Backend API | private backend repo |
| pulse-core types | this repo `packages/pulse-core/` |

## Endpoint defaults

Portal and analytics hub (`/analytics`) use **`https://api.streampulse.stream`** by default. Use `http://localhost:8081` only when explicitly debugging a local backend (not `:8090`).

## Verification commands

```bash
# Portal preflight (see local-dev-runbook.md)
cd streampulse-web && npm install
npm run dev:hosted   # Vite → https://api.streampulse.stream
curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:5173/analytics

# Portal/extension tests
npm run typecheck && npm test
npx playwright test tests/e2e/analytics-hub-ux.spec.ts tests/e2e/hub-audit-regression.spec.ts --workers=1

# Hosted API
curl -s https://api.streampulse.stream/v1/extension/health
curl -s "https://api.streampulse.stream/v1/public/hub" | head -c 500
```
