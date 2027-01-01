# StreamPulse for Firefox — AMO submission and source build

How the Firefox package is built, what addons.mozilla.org (AMO) needs with it,
and how a reviewer rebuilds the exact files from source. Companion to
[`release.md`](./release.md) and the Chrome Web Store listing doc; the listing
text, single purpose and permission reasons are the same for every store.

Nothing here authorizes an upload. The owner uploads and submits.

---

## The Firefox package

| Item | Value |
|------|-------|
| Build | `npm run package:firefox` (build, zip, validate in one step) |
| Output | `streampulse-extension-firefox-<version>.zip` plus `.sha256` and `.validation.json` |
| Manifest | `manifests/firefox.json` (MV3) |
| Add-on ID | `streampulse@streampulse.stream` (`browser_specific_settings.gecko.id`; never change it after the first listing) |
| Minimum Firefox | `140.0` desktop (`strict_min_version`; the built-in data-collection consent needs 140) |
| Firefox for Android | Not supported. Leave **Firefox for Android** unchecked on upload; AMO's linter warns that Android needs 142 for the data-collection key, which only matters for an Android listing |
| Background | `background.scripts` + `type: "module"` (an event page). Chrome and Edge use `background.service_worker` with the same file |
| Permissions | The default build has `storage` and `scripting`, without a Twitch follows client or account sign-in. The generated manifest drops `identity`. The Twitch and StreamPulse API host patterns match Chrome. |
| Data collection | Required categories are `browsingActivity` for channel and replay requests, `authenticationInfo` for installation credentials and `financialAndPaymentInfo` for membership and payment status. No optional technical data category with both uploads off. No card entry in the extension. |

`package:firefox` refuses a version whose `src/shared/release-notes.json` entry is
not `"released"` with a `releasedAt` date, the same as the other store targets.
Build the upload from the release commit only.

The desktop-only manifest must omit `browser_specific_settings.gecko_android`.
Its presence explicitly enables Android and makes AMO's Android checkbox checked
and unavailable. The package validator rejects that declaration, including an
empty object. Keep desktop `strict_min_version` at `140.0` for Firefox 140 ESR.
With addons-linter 10.15.0 this produces the known manifest warning
`KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`; it does not block desktop
validation and is not a reason to declare unsupported Android compatibility.
The extension build also removes React DOM's unused `dangerouslySetInnerHTML`
writer, so its four former `UNSAFE_VAR_ASSIGNMENT` warnings should be absent.

### Firefox-specific behavior

- Extension pages use `moz-extension://<per-profile UUID>/`; message sender
  checks accept that scheme with the stable Gecko add-on ID.
- Firefox has no manual update check, so Settings > Updates hides **Check now**;
  updates come from AMO.
- Usage and diagnostics uploads are both compiled off in this candidate.
  The package validator checks both switches and requires optional
  `technicalAndInteraction` only when an upload is enabled. Check the
  fresh ZIP, in-product choice and browser consent separately on install
  and upgrade. See [Mozilla’s data consent guide](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).
- Firefox grants the listed host permissions at install (shown in the install
  prompt), but people can switch an add-on's site access off later in
  `about:addons`; the panel then has no Twitch access until it is switched back on.

### No device link in Firefox builds (D20)

The Chrome privacy answers for 0.2.2 also cover two opt-in paths: the
invited-tester device link (an opaque device credential) and bookmarks and
history saved to a linked account. Firefox's manifest declares no website
content or activity collection, so Firefox builds leave the device link out
(owner decision D20). Chrome and Edge keep it.

**Become a Supporter** is in Firefox builds from 0.2.6. Its connection only
pays: bookmarks, notes and watched history stay in the browser and are never
synced (`src/background/myMoments.ts`), so it needs no website content or
activity category.

- It is compiled out, not hidden. `src/shared/deviceLink.ts` turns it off when
  the build target is `firefox`, so the Firefox package has no "Connect tester
  account" button, no link code screen, no `/v1/account/device-links`
  requests and no link to the `/account/link-device` page.
- `scripts/validate-extension-package.mjs` checks the packaged files. A Firefox
  package fails if any bundle contains `/v1/account/device-links`,
  `/account/link-device`, "Connect tester account" or the older "Connect this
  extension". A Chrome, Edge or
  development package fails if it lost the link. `npm run package:firefox`
  and CI run this check; `tests/deviceLink.test.ts` and
  `tests/deviceLinkSettings.test.tsx` cover the switch, the worker and the
  settings page.
- To bring the link to Firefox later, first declare the account data as
  optional Firefox data collection (for example `authenticationInfo`,
  `websiteActivity`) and ask for it with `permissions.request({ data_collection })`
  before linking, as `src/shared/firefoxDataConsent.ts` does for technical
  data. Change the switch, the package check and the manifest declaration
  in the same commit.

### Verified on 2026-10-10 (Firefox 157.0.1, Windows)

From #75 at `7aadb044`, packaged in a scratch copy with a scratch-only release
date: `package:firefox` and validation pass; AMO's `addons-linter` 10.14 reports
0 errors; `test:e2e:firefox` passes; on public Twitch pages a live channel, a
VOD and an offline channel load the panel and its stylesheet, the live chart and
the VOD recap with Top Moments draw, quick settings opens with the Supporter
card stage (the lazily injected `content/supporter-card.js`), and the panel and
popup links open `streampulse.stream/analytics…`, `/discord` and the settings host.

---

## Source code submission

AMO asks for source when the package holds minified or bundled code. The
package is built with Vite (Rolldown) and minified with Terser, so **answer Yes**
and upload a source archive with every version.

### Make the source archive

The build stamps the commit into the bundles (`dev-<12-char commit>-clean`) and
writes a build provenance record, both from git. A plain `git archive` has no
`.git`, so its build would differ and stop at the provenance step. Upload a
shallow clone that keeps `.git` instead:

```bash
# From any machine with git: the release tag or the exact release commit.
git clone --depth 1 --branch <release-tag> https://github.com/Aron-Chu/streamclone-pulse.git streamclone-pulse-<version>-source
cd streamclone-pulse-<version>-source
git status --porcelain   # must print nothing
cd ..
zip -qr streamclone-pulse-<version>-source.zip streamclone-pulse-<version>-source
```

Do not add `node_modules`, `dist` or ZIPs to the archive. The repository is
public, so the archive holds nothing private; still run a quick look for stray
files before uploading.

### Build instructions for the reviewer (paste into "Notes to reviewer")

```text
Build environment: any OS with Node.js 22.12 or newer (tested: Node 22.22.2 / npm 10.9.7
on Ubuntu 24.04, and Node 24.15.0 on Windows 11), npm, and git on PATH.

1. Unzip the source archive and cd into streamclone-pulse-<version>-source
   (it is a git checkout; the build reads the commit id from .git).
2. npm ci
3. npm run package:firefox
4. The add-on files are in dist/ and zipped as
   streampulse-extension-firefox-<version>.zip.

All dependencies come from package-lock.json. The build does not download
anything else. Bundling: Vite 8 (Rolldown); minification: Terser.
Readable sources: src/ (extension), packages/pulse-core and packages/pulse-charts
(in-repo libraries).
```

The build is byte-reproducible: on 2026-10-10 a Windows build and an Ubuntu
(WSL) build of the same commit produced identical `dist/` files (all 22 files,
same SHA-256), and a second Windows build from a fresh shallow clone matched too.
For each release, enumerate rebuilt files with `listPackableDistFiles` in
`scripts/extension-package-lib.mjs`. Require that complete packaged file-name
set to equal the attested ZIP's file entries, and compare each file's SHA-256.
The local `extension-target.json` is intentionally excluded from packaging.
ZIP timestamps can change the archive hash even when all packaged files are
identical. Keep `.git`
at the signed tag's commit in the source archive because the build embeds that
commit ID. Record the exact Node.js and npm versions from the release-artifacts
run and the verified source rebuild in the AMO reviewer notes; CI's `22` setting
selects a floating Node.js release, not a fixed patch version.

### Reviewer notes worth including

- `content/twitch.js` is the only declared content script (Twitch pages only).
  It renders the panel in a closed shadow root and does not change Twitch chat.
  The chat effects, frames and crests below are separate files that decorate chat
  on the person's own screen.
- The background injects packaged files with
  `scripting.executeScript({ files })` into the Twitch tab only when needed;
  none is remote code.
  `content/afterglow.js` (the Afterglow header look, only for a Supporter who
  has it on), `content/wallpaper.js` (the panel wallpaper, only for a Supporter
  who has one on; drawn in the tab, nothing is uploaded),
  `content/wallpaper-city.js` and `content/wallpaper-scenes.js` (the drawings of
  seven of those wallpapers, when one is shown),
  `content/glass.js` (the glass edge of the panel's bar; with Stream light
  chosen it reads a 12 by 20 dot copy of the picture in the tab for its
  colors, and nothing is kept or sent),
  `content/live-cards.js` (Catch up for someone who joins late, the Mini dock,
  and an optional card that draws the picture on screen when chat spikes; that
  picture is never kept or sent), `content/motion.js` (the
  panel's own motion), `content/theatre-chat.js` (styles that put
  chat over the video in theatre mode, only when it is turned on),
  `content/moment-frames.js` (only while Moment pictures is on; it keeps small
  player stills in the tab's memory), `content/catch-me-up.js` (when the
  panel shows a stream recap), `content/settings-window.js` (the panel's
  Settings window, when the pointer or focus first reaches its gear, or a Settings button in the panel is pressed), `content/recap.js` (the
  panel's stream recap views, the first time the panel shows one),
  `content/recap-best.js` (added just before it: the recap's one Top moments
  list, Watch best 5 with its bar on the player, what the person missed and
  the stream's story; nothing is uploaded),
  `content/panel-arrange.js` (Arrange, for moving or removing the live panel's
  islands, the first time the person holds one or presses Arrange; the order is
  kept in this browser, nothing is uploaded), `content/islands.js` (the live
  panel's extra islands, the first time the person adds one with Arrange;
  Firefox doesn't offer Will it last?, which needs the battery level),
  `content/top-slot.js` (the top of
  the live panel, the emote tube and its widgets, when the live panel shows its
  top), `content/my-moments.js` (My Moments in the panel, this channel's
  saves, the first time the panel's bookmark button is hovered, focused or
  pressed) and `content/streamers.js` (Across Twitch, a widget for that top
  with Following, This game and Busiest, the first time the person puts it
  there; Following's list of channels is kept in this browser and is never
  uploaded as a list) and `content/top-more.js` (the lines above that top:
  While you were away, Chat's chanting and Next moment, the first time one can
  show), `content/clip-press.js` (only after choosing Clip on Twitch
  for a selected moment with a matching replay, in a new Twitch tab.
  It checks the player and time before pressing the native control once.
  The viewer decides whether to publish)
  and `content/chat-page.js` (Settings > Chat, with every chat effect drawn on
  sample lines, when the Settings window opens) are injected the same way.
- The background registers two packaged content scripts for Twitch pages with
  `scripting.registerContentScripts`, each only while its setting is on:
  `content/chat-effects.js` with `content/chat-frames.js` (chat effects: a
  message that starts with a colour, motion or frame word like `gold:wave:`
  shows in that colour, moves once or gets that border; on
  unless the person switches Show chat effects off) and `content/chat-badges.js`
  (Supporter crests and name paints in chat, while Show Supporter crests in chat
  is on and the public Supporter list has someone to show). Both read the chat
  on screen and add their own nodes on this computer only; nothing is stored or
  sent.
- The background reads Twitch's own page state with
  `scripting.executeScript({ world: "MAIN", func })` to find the current
  stream and VOD ids; the functions are bundled, and their results are only ids.
- From 0.2.8, the build replaces React DOM's unused `dangerouslySetInnerHTML`
  writer with a throwing stub (`scripts/lib/react-dom-inner-html.mjs`). The
  extension does not use that prop. Package validation scans dot-property
  `innerHTML`/`outerHTML` assignments and rejects non-literal values and `+=`
  writes. This scan does not cover bracket-property writes or other HTML APIs.
  The four former React `UNSAFE_VAR_ASSIGNMENT` warnings are absent from the
  0.2.8 candidate checked with addons-linter 10.15.0. Run the linter again on
  the final release ZIP; it is a separate check from the package scanner.
- The one manifest warning, `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`,
  concerns Android only. This desktop-only package intentionally omits
  `gecko_android` and retains Firefox 140 ESR support.
- No remote code, `eval` or `new Function`. The extension's calls to StreamPulse
  go to `api.streampulse.stream`. Scripts in the Twitch tab can also ask Twitch for
  stream, replay and picture data, without cookies. Emote, avatar and game images
  load as plain `<img>` elements, so `host_permissions` lists no image CDN.

---

## Before each Firefox upload

1. Release commit sets the version `"released"` with its date (same commit as Chrome and Edge).
2. `npm run package:firefox` passes on that commit. Its output includes
   `REQUIRED: firefox build has no device link`.
3. `npm run test:e2e:firefox` passes against that ZIP (installs it in Firefox and opens Settings, the popup and a background message). Set `GECKODRIVER_PORT` to pin geckodriver to a free port; if the first run fails with "Process unexpectedly closed with status 0", Firefox was most likely applying an update on launch (seen once on 2026-10-10); run it again.
4. AMO linter clean of errors: `npx addons-linter streampulse-extension-firefox-<version>.zip`.
5. Source archive made from the same commit as above.

## Twitch sign-in later

`manifests/firefox.json` is a template. With both features off, the
generated Firefox manifest omits `identity`. Before enabling Twitch
sign-in, review account identity, bookmark and watched-history collection
with the Firefox declaration and consent flow. A follows-enabled build
also needs its own disclosure and Twitch application configuration.
Use Firefox's own redirect host derived from the Gecko add-on ID
(`browser.identity.getRedirectURL()`).
Register that URL with the Twitch application before a Firefox build ships
sign-in; it is different from the Chrome and Edge redirects.
