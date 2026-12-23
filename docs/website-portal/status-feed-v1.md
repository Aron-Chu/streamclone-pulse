# Status snapshot (status-feed v1)

`/status` shows one snapshot written by the status probe. The probe checks the website, the API,
live chat, Moments and sign-in once a minute from outside our servers. Nobody writes the page or
its incidents by hand: the snapshot carries states, times and fixed keys, and the page turns them
into words (`streampulse-web/src/lib/statusFeed.ts`).

## Where the page reads it

`VITE_STATUS_FEED_URL`, default `/status/feed.json` on the site itself. Whether a second address
should serve it while the site is down is an open question; the page takes any address that
answers with this JSON and allows the site's origin. An address on another origin must also be
added to `connect-src` in the site's CSP (`index.html` and `public/_headers`), or the browser
blocks the read and the page shows Unknown everywhere.

The page reads it on open, then every 60 seconds while the tab is visible, and at once when the
tab comes back. It pauses while hidden. Check again reads at once. Each read also asks the API
from the visitor's browser (`/v1/extension/health`), shown as its own line.

## Rules the page keeps

- A snapshot more than three minutes old means the checks stopped: every part reads Unknown,
  and the page adds the missed checks to the top of the log itself.
- No snapshot, an unreadable one or another version: every part reads Unknown.
- A snapshot stamped more than three minutes ahead of the visitor's clock is not read, so it
  cannot stay Working while re-reads fail. A clock off by less still reads it.
- Unknown is never shown as Working (guardrail policy). Any state the page does not know is Unknown.
- A failed re-read keeps the last snapshot, which then ages into Unknown.

## Shape

```jsonc
{
  "v": 1,
  "generatedAt": "2026-12-06T22:30:00Z",   // the newest check
  "overall": "up" | "partial" | "down" | "unknown",
  "since": "…" | null,                     // when the current state began
  "passingSince": "…" | null,              // when every check last started passing
  "cause": "unreachable" | "api_errors" | "chat_behind" | "checks_stopped" | null,
  "stoppedAt": "…" | null,
  "chat": { "newestMinute": "…" | null, "behindMinutes": 21 | null, "reading": true },
  "components": {                          // site, api, chat, moments, signin
    "api": { "state": "up" | "down" | "unknown" | "off", "since": "…" | null }
  },
  "log": [                                 // runs of the same result, newest first, at most 12
    { "from": "…", "to": "…", "n": 47, "key": "unreachable", "state": "up" | "down" | "first" | "unknown",
      "parts": ["api"], "minutes": 5, "alerted": true, "chatAge": 10, "chatMinute": "…" }
  ],
  "days": [{ "day": "2026-12-06", "up": 1380, "down": 47, "unknown": 0 }],   // UTC days, minutes, at most 90
  "incidents": [                           // newest first
    { "id": "…", "parts": ["api", "chat"] | ["checks"], "state": "ongoing" | "resolved",
      "start": "…", "end": "…" | null,
      "events": [{ "at": "…", "kind": "down" | "update" | "back" | "no_check", "key": "unreachable", "n": 3, "parts": ["chat"] }] }
  ]
}
```

A component marked `off` is not shown. `overall` is `down` when the API is down, `partial` when
another part is down, `unknown` when any part is unknown, otherwise `up`.

### Keys

Log runs: `all_ok`, `chat_lag`, `unreachable`, `nothing_answers`, `api_errors`, `chat_behind`,
`site_down`, `parts_down`, `parts_unknown`, `blocked`, `no_check`, and one-minute events
`first_fail`, `first_api_error`, `marked_down`, `api_errors_marked_down`, `chat_marked_down`,
`part_marked_down`, `alert_api_errors`, `alert_chat_behind`, `first_pass`, `marked_up`, `checks_back`.

Incident events, as `kind/key`: `down/unreachable`, `down/api_errors`, `down/chat_behind`,
`down/part_down`, `update/chat_down`, `update/part_down`, `update/part_back`, `update/alerted`,
`back/back`, `back/checks_back`, `no_check/no_check`, `no_check/blocked`.

A new key needs its sentence in `statusFeed.ts` before the probe sends it; until then the page
shows a plain fallback line.

## Local preview

```bash
npm run dev:status-feed                    # made-up snapshots on 127.0.0.1:8099
VITE_ALLOW_LOCAL_BACKEND=1 VITE_STATUS_FEED_URL=http://127.0.0.1:8099/status/feed.json npm run dev
```

Open `/status?spBackend=http://127.0.0.1:8099` so the page's own browser check also goes to the
fixture server instead of the live API. Port 8099 is the local port the page's CSP allows.

Pick a scenario at `http://127.0.0.1:8099/scenario/<name>`: `healthy`, `unreachable`, `errors`,
`chat-behind`, `checks-stopped`, `stale`, `none`. Tests use the same fixtures
(`scripts/fixtures/statusFeedFixtures.mjs`).
