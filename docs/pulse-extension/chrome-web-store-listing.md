# Chrome Web Store listing copy — StreamPulse

## Local 0.3.1 candidate · unpublished

The public version is **0.3.0**. Version **0.3.1** is in local testing.
Keep release notes undated until release approval. The following copy is a draft.
Recheck each store's privacy fields, screenshots and localized text before submission.
Keep account, sales and shared badge claims out of the description.

## Historical / published (verify in dashboard)

| Field | Value |
|-------|--------|
| Listing URL | https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg |
| Extension ID | `nifgoonpcgmdhiffcpmhndjgkgahnelg` |
| Privacy policy | https://streampulse.stream/privacy |
| Support URL (site) | https://streampulse.stream/support |
| Terms of use | https://streampulse.stream/terms |
| Cancellation & refunds | https://streampulse.stream/refunds |
| Supporter offer | https://streampulse.stream/supporter |
| Privacy contact | privacy@streampulse.stream |
| Manifest name | StreamPulse |
| Dashboard Support URL | **Owner confirmation required** — public scrape is not authoritative |

### Obsolete package (do not upload)

| Field | Value |
|-------|--------|
| Prior `PACKAGE_BUILD_COMMIT` | `ada58beb620a0955030528f46a5bc66e3c3010cb` |
| ZIP SHA-256 | `ae8d9b835d8459e4b886fad6948e903d6c0c9bae035119ad018cd42fbb253075` (205,205 bytes) |
| Status | Historical audit only — **obsolete for upload** after privacy/support/manifest program changes |

Do **not** use “Streamclone Pulse” in store-facing fields.

---

## Next store candidate: 0.3.1 listing fields

The [previously approved listing](../../store/cws/listing-0.2.7.md) remains an archive.
The manifest supplies the name and summary. The in-panel language selector is independent of the store listing.

### Item name
```
StreamPulse: Twitch Chat Stats & Top Moments
```

### Summary (≤132 characters)
```
Track Twitch chat stats and 7TV emotes on the live Pulse chart. Find Top Moments and jump to a replay when a VOD is available.
```

### Detailed description
```
Find the minute Twitch chat took off. Open Pulse at the top of chat to see messages, emotes and viewers over time. A spike can take you back to the moment that sparked it.

Free, with no account needed. Live charts cover Twitch's busiest channels. Other channels may show past data or no data.

• Compare chat and 7TV emote activity by minute. Point to the chart for the numbers.
• Select Top Moments to see which emotes people used. Save a timestamp in My Moments.
• Open Past Streams for the recap of a tracked broadcast. When a Twitch VOD is available, Jump takes you to the replay.
• Use Clip to ask Twitch to open its editor at the selected moment. You need to be signed in to Twitch and the channel must allow clips. You decide whether to publish.
• Choose your widgets, arrange the panel, and switch between Solid and Glass in Settings.
• Find the source on GitHub from the panel or Updates & help.

Choose English, Spanish, Brazilian Portuguese, Japanese or Traditional Chinese in Settings → Panel → Language. Some advanced controls and notices remain in English. Coverage and replay availability vary by broadcast.

StreamPulse requests aggregate activity for the channel or video you are viewing. See https://streampulse.stream/privacy for details.
Help and feedback options are available at https://streampulse.stream/support.

StreamPulse is an independent project with no affiliation with Twitch or 7TV.
```

### Category
`Social Networking` on Chrome.

### Language
English, Spanish, Brazilian Portuguese, Japanese and Traditional Chinese names
and summaries. Review all five listings alongside the corresponding panel, settings and trial. Keep the English fallback disclosure.

### Single purpose
```
Show Twitch chat and emote activity for the stream or VOD you are watching, in a panel beside Twitch chat.
```

### URLs
| Field | Value |
|-------|-------|
| Support URL | `https://streampulse.stream/support` |
| Homepage | `https://streampulse.stream/` |
| Privacy policy | `https://streampulse.stream/privacy` |

---

## Graphic assets

| Asset | Path | Size |
|-------|------|------|
| Archived screenshots (replace before submission) | `store/cws/screenshots/` (see `manifest.json` there) | 1280×800 |
| Store icon | `store/cws/icons/icon128.png` | 128×128 RGBA |
| Small promo tile | `store/cws/icons/small-promo-440x280.png` | 440×280 |
| Marquee promo tile | `store/cws/icons/marquee-1400x560.png` | 1400×560 |

From 0.2.7 the five screenshots are captured on real twitch.tv: the 0.2.7
`dist/` on xQc's live stream (chart hover, a picked minute, Top Moments, an
opened moment) and on one of his past broadcasts (Jump in VOD), in Twitch's
dark theme and theatre view, with nothing drawn on top. They show a real
streamer and his viewers' names as captured, by the owner's pick of
2026-11-15; `store/cws/README.md` has the frame list and the same-day swap to
the fixture set from
`tests/e2e/specs/cws-extension-screenshots.mocked.spec.ts`. The 0.2.6 set
came from that mocked fixture.

---

## Permission justifications (0.3.1 store candidate)

The store manifests (`manifests/cws.json`, and the same lists in `edge.json`
and `firefox.json`) request `storage`, `scripting`, `identity` and two hosts:
`https://api.streampulse.stream/*` and `https://*.twitch.tv/*`. Earlier store
manifests in this repo also asked for five image CDNs (7TV, BetterTTV,
FrankerFaceZ, Twitch's static CDN and `cdn.streampulse.stream`); 0.2.2 drops
them, because the panel shows emote, avatar and game images as ordinary
images, which need no host permission, and a store build never fetches image
bytes. Dropping hosts lowers privilege, so existing installs update without a
new permission prompt. Compare the final manifest and exact scripts
with the published 0.3.0 package before submission. Recheck every justification
below against that build.

### storage
```
Stores StreamPulse settings (theme, panel placement, chart preferences) in chrome.storage.sync, which the browser may sync between devices; short-lived chart and coverage caches in chrome.storage.session; and bookmarks, notes, optional watched history and saved moment pictures in this browser (up to 300 pictures or 8 MB). An optional seven-day preview of panel looks stores its start time in this browser. Starting the preview does not require a card or create a subscription. Extension-only IndexedDB also keeps private account/access credentials, an installation key, connection state, a pending appearance choice and payment or recovery progress. If you press Become a Supporter, the install key identifies this browser to the StreamPulse API. Bookmarks, history and pictures stay here unless you link an invited-tester StreamPulse account. Linked bookmarks can sync, as can watched history if enabled. Notes and pictures stay in this browser. Twitch page scripts cannot read the extension-only credentials.
```

### scripting
```
Only on Twitch tabs, using code packaged in the extension:
1. VOD id: a function reads stream and VOD ids from the page; if missing, it asks gql.twitch.tv for the archive id without cookies.
2. VOD pictures: a function reads Twitch preview pictures or a few seconds of low-resolution VOD video (gql.twitch.tv, usher.ttvnw.net, video servers), without cookies.
3. Packaged files the worker injects or registers:
- content/afterglow.js: the Afterglow header effect when the selected appearance allows it.
- content/wallpaper.js: draws the chosen panel wallpaper in the tab during an active local preview or eligible membership. No wallpaper is uploaded.
- content/moment-frames.js: small player stills while Moment pictures is on, kept in tab memory; saved moments keep one picture in this browser. Nothing is uploaded.
- content/catch-me-up.js: the top of a stream recap.
- content/settings-window.js: the panel's Settings window, when the pointer or focus first reaches its gear, or a Settings button in the panel is pressed.
- content/recap.js: the panel's stream recap views, the first time the panel shows one.
- content/panel-arrange.js: Arrange, for moving or removing the live panel's islands, the first time you hold one or press Arrange. The order is kept in this browser; nothing is uploaded.
- content/islands.js: the live panel's extra islands (Versus usual, Chat range, Will it last?, Rising emotes and Stream calendar), the first time you add one with Arrange. Will it last? is offered only on battery power and reads the battery level on this computer; the reading is never stored or sent.
- content/top-slot.js: the top of the live panel, the emote tube and its widgets, when the live panel shows its top.
- content/my-moments.js: My Moments in the panel, this channel's saves, the first time the panel's bookmark button is hovered, focused or pressed.
- content/streamers.js: Across Twitch, a widget for the top of the live panel (Following, This game and Busiest), the first time you put it there. Following's list of channels is kept in this browser and is never uploaded as a list.
- content/top-more.js: displays While you were away, Chat's chanting or Next moment above the chart when available. Chat's chanting reads the chat on your screen on this computer only; nothing is stored or sent.
- content/clip-press.js: the panel can preload this helper on hover or keyboard focus. Only an explicit Clip action asks Twitch to open its editor. Clip on a selected moment opens a new Twitch replay tab at the chosen time and checks the player, time and available Clip control there before pressing it once. StreamPulse does not submit the clip.
- content/chat-badges.js: Supporter crests and name paints in chat, only while Show Supporter crests in chat is on and the public Supporter list has someone to show. It reads the chat on your screen and adds the crests on this computer only; nothing is sent.
- content/chat-effects.js: chat effects, a message that starts with a colour or motion word like gold:wave:, on unless you switch Show chat effects off. It reads the chat on your screen on this computer only; nothing is stored or sent.
4. Popup: reads the channel avatar Twitch shows and checks whether the panel is showing.
The Pulse panel is the declared content script and does not need this permission.
```

### identity
```
Only for Your Twitch follows, an optional part of the Your streamers widget. When you press Connect Twitch, the extension opens Twitch's own sign-in window (identity.launchWebAuthFlow) and asks Twitch for one read-only permission, user:read:follows, which lists the channels you follow that are live. You sign in on Twitch's page, never inside the extension. The access Twitch grants is kept in this browser's extension storage and is sent only to Twitch (id.twitch.tv to check or end it, api.twitch.tv to read live follows), never to StreamPulse. Disconnect, in the widget or in Settings, ends it at Twitch and deletes it. It is not a StreamPulse account and does not sign you in to StreamPulse.
```

### Host permissions (one field)
```
https://*.twitch.tv/*: runs the bundled content script on Twitch channel and VOD pages to show the Pulse panel and identify the channel, stream or VOD being watched; lets the packaged scripts described under scripting run there, including the cookie-free VOD picture reads; and lets the toolbar popup see which Twitch page the active tab shows. A packaged function may also ask gql.twitch.tv for the live stream's archive VOD id, without cookies. If you connect Your Twitch follows, the background asks id.twitch.tv to check or end that connection and api.twitch.tv which of your follows are live, without cookies.
https://api.streampulse.stream/*: fetches aggregate chat and emote activity, Top Moments and coverage for that channel, stream or VOD. If you press Become a Supporter, it registers this install's random key with the API and reads its membership and payment state using private access credentials. If you link an invited-tester StreamPulse account, it also saves your bookmarks, and your watched history if you turn on sync, to that account.
Emote, avatar and game images need no host permission. No remote code is loaded from either host.
```

### Remote code
```
No. All JavaScript is packaged with the extension. No remote JavaScript or WebAssembly is downloaded or evaluated.
```

---

## Feedback in the local 0.3.1 store build

The user opens their own email app and decides whether to send the report.
The email link has no subject, message or diagnostics in its URL. Opening it
does not confirm delivery. Verify that no native submission occurs in this build.

## Privacy changes for a candidate with native feedback

Future proposal only. Sending through the API requires a deployed endpoint,
reviewed consent and disclosures, and a verified inbox receipt.

Review these proposed answers against the packaged build and the live
[privacy policy](https://streampulse.stream/privacy#extension-feedback).
The historical 0.2.7 table below predates native reports. Verify the actual
[dashboard selections](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) before submission.

| Data category | Proposed answer | Why |
|---------------|-----------------|-----|
| Personally identifiable information | **Yes** | The sender can include a reply email. The API also uses the network address to limit requests. |
| Personal communications | **Yes** | The sender writes a message for the team. The API emails it through Resend with the category, area and any optional extension version, browser family and operating system family. A random request ID helps prevent duplicate sends. |

Review health and location separately from personal communications. The form
does not attach Twitch chat, page addresses, screenshots or browsing history.
Verify all other categories and certifications for the candidate as a whole.

## Privacy practices (dashboard) for 0.2.7

| Data category | 0.2.7 answer | What the extension actually does |
|---------------|--------------|----------------------------------|
| Website content | **Yes** | Sends the channel, stream or VOD identifiers of the Twitch page you open to the StreamPulse API to fetch aggregate activity. |
| Web history | **Yes** (conservative) | That request reveals which Twitch channel, stream or VOD you opened. Watched-moment history stays on the device unless you link a StreamPulse account (invite-only in 0.2.2) and turn on history sync; then it is saved to that account. |
| Authentication information | **Yes** (extension credentials) | The Supporter control keeps a random install key and private access credentials in extension-only storage, and sends them only to `api.streampulse.stream` to read the connection and membership; no passwords are collected. If you connect Your Twitch follows, the read-only access Twitch grants (`user:read:follows`) is kept in this browser and sent only to Twitch, never to StreamPulse. |
| Personally identifiable information | No | No name, email or Twitch identity is collected by the currently offered store flows: Sign in with Twitch is compiled off, and email restore is not offered while Supporter sales are closed. Your Twitch follows reads your Twitch login and live follows from Twitch into this browser; the list and the access are never sent to StreamPulse. To show recent moments, Your streamers asks the StreamPulse API about up to five of those live channels that StreamPulse already charts, the same request a channel page makes, without your Twitch login or that access. |
| User activity | **Yes** (only with a linked account) | Without an account, bookmarks, notes, watched history and saved pictures stay in the browser. If you link an invited-tester StreamPulse account, bookmarks and watched history can be saved to that account. |
| Financial and payment information | **Yes** (Supporter control only) | The extension reads membership and payment state when connected. Checkout is Stripe-hosted and sales are not open yet; the extension never reads card details. |
| Personal communications, health, location | No | Chat messages are never stored or sent by the extension. Your Twitch tab counts the chat lines and emotes on screen for chat speed and, with Show chat effects on, looks at how each message starts; both stay on this computer. |
| Certifications | All three | Not sold to third parties; not used for unrelated purposes; not used for creditworthiness. Matches the Limited Use statement on `/privacy`. |

The package carries the same disclosures in its Firefox manifest. Supporter
sales remain closed, so no payment form is shown inside the extension.

---

## Next candidate submission checklist (all unchecked)

1. [ ] Confirm the approved source, version, release date and release notes for 0.3.1. Leave the packaging gate closed during local testing.
2. [ ] Build store-target package from the release SHA (no localhost hosts)
3. [ ] Run typecheck, unit tests, packaging, and store-target package validation
4. [ ] Recapture and review screenshots from that package `dist/`
5. [ ] Record package commit, size, and SHA-256 for the **new** candidate
6. [ ] Remote CI green on that SHA (jobs actually executed)
7. [ ] Owner uploads new ZIP + screenshots; pastes listing and permission fields
8. [ ] Set privacy URL (`/privacy`), Support URL (`/support`), and Limited Use/data disclosures
9. [ ] Confirm dashboard Support URL matches `https://streampulse.stream/support`
10. [ ] Submit for review only with owner authorization
11. [ ] After approval: update public install CTA only if owner authorizes

**Forbidden:** uploading ZIP SHA `ae8d9b835d8459e4b886fad6948e903d6c0c9bae035119ad018cd42fbb253075`.

**Not automated:** Google account / Developer Dashboard submit — human only.
