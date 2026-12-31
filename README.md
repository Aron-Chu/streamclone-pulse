<p align="center">
  <img src="docs/readme/chorus.svg" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <b>English</b> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.ja.md">日本語</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

<p align="center">
  <strong>Find the moments that made Twitch chat react.</strong><br>
  Follow live chat stats and 7TV emotes, then jump to the replay. For Chrome, Edge and Firefox.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="Add to Chrome" src="docs/readme/chrome.svg" width="124" height="40"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="Get it for Edge" src="docs/readme/edge.svg" width="124" height="40"></a>
  <a href="https://addons.mozilla.org/en-US/firefox/addon/streampulse/"><img alt="Get it for Firefox" src="docs/readme/firefox.svg" width="124" height="40"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream">Website</a> ·
  <a href="https://streampulse.stream/analytics">Analytics Hub</a> ·
  <a href="https://streampulse.stream/help">Help</a> ·
  <a href="https://streampulse.stream/discord">Discord</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <a href="docs/readme/ginger-walkthrough.mp4">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/ginger-still.webp">
      <img src="docs/readme/ginger-preview.webp" width="800" alt="Ginger watches a paw while sample chat messages show the Wave and Bounce effects. Open the full walkthrough.">
    </picture>
  </a>
</p>

<p align="center"><sub>Chat effects in a sample chat · <a href="docs/readme/ginger-walkthrough.mp4">Watch the 46-second walkthrough</a></sub></p>

---

## Get started

- **With the extension:** install from your browser’s store above (Brave uses the Chrome Web Store). On a Twitch channel, select **Pulse** beside **Chat**.
- **Without installing:** the [Analytics Hub](https://streampulse.stream/analytics) charts selected channels live. A gap means that minute wasn’t recorded, and installing can’t fill it in.

## Find a moment

<p align="center">
  <img src="docs/readme/steps-strip.png" width="880" alt="Three Pulse panels, left to right: the chart with one tall chat spike; Top moments ranking five chat and emote spikes; a selected moment with its top emotes and the Jump, Clip and Save buttons.">
</p>

1. **Read the chart.** Hover a minute to compare chat, emotes and viewers. Select it to keep the numbers.
2. **Pick a reaction.** Top moments ranks the spikes. **Save** keeps one in **My Moments**.
3. **Jump to the replay.** **Jump** opens that minute in the Twitch VOD when one is available. **Past Streams** lists earlier broadcasts and their recaps.

**Guides:** [Find highlights in a Twitch stream](https://streampulse.stream/guides/find-twitch-moments) · [Build a Twitch VOD timestamp link](https://streampulse.stream/guides/twitch-vod-timestamps)

## See it on a replay

https://github.com/user-attachments/assets/69834076-7779-465e-bdc9-0233dab14694

<p align="center"><sub>The Pulse panel beside a Twitch replay: the stream recap, a pinned game, a zoomed chart and one emote over time, then <b>Jump</b> and <b>Save</b>.</sub></p>

## Supporter looks

https://github.com/user-attachments/assets/1f1bcd41-759b-44d1-9348-af862460074b

<p align="center"><sub>Wallpapers behind the panel, a painted header, and emote rain when chat spikes. The rain is shown in the Settings preview. Try the looks on Twitch free until Supporter goes on sale.</sub></p>

---

## What’s new

<sub>The panel pictures show version 0.3.1 with sample data. Check your browser’s store for the version available to you.</sub>

<details open>
<summary><b>0.3.4</b> · A new look, better recaps and Catch up</summary>

The panel is black, with a glass bar that floats over it. A past stream’s recap lists its best minutes, and **Watch** plays them one after another when the replay is available. **Catch up** does the same when you join a live stream late, then takes you back to live.

**Settings → Chat** adds 20 frames for chat messages. **Settings → Chart** can show chat, emotes or viewers on their own. Supporter looks no longer stop after 14 days.

</details>

<details>
<summary><b>0.3.3</b> · Two new wallpapers</summary>

**Emote reel** and **Emote harbour** join the wallpaper library. Settings shows all 24 wallpapers as pictures, with a live preview.

</details>

<details>
<summary><b>0.3.2</b> · Performance fixes</summary>

Opening **Past Streams** no longer requests the same list twice. StreamPulse also uses less memory when updating the chart and does less work as chat messages arrive.

</details>

<details>
<summary><b>0.3.1</b> · Change the language, try Supporter looks, make a Twitch clip</summary>

### Change the language

Open the gear in the Pulse panel, choose **Panel**, then use **Language** at the top. You can also search Settings for a language by its own name. The same control appears on the extension’s options page.

**Browser default** follows your browser when supported. Choose **English**, **Español**, **Português (Brasil)**, **日本語** or **繁體中文** to override it. Open panels update without refreshing Twitch. The preference uses browser extension sync storage.

Translations cover the main settings, live stats, replay controls and Supporter looks. Some advanced controls, errors and release notes remain in English. StreamPulse keeps chat messages, channel names, saved notes and emote names as written.

### Try Supporter looks

1. Open **Supporter** in the Twitch panel or on the extension page. **Try the looks** lets you preview colors and wallpapers before anything changes on Twitch.
2. Pick a wallpaper and click **Use on Twitch**. Your panel wears it from then on.
3. Looks are free until Supporter goes on sale. The chart, replays and saved moments stay free either way.

Free looks apply to this browser profile and survive restarts. They don’t require a card, bill you or grant a public chat badge. Paid checkout is unavailable.

### Make a Twitch clip

The **Next moment** time is where playback will start. On a replay, **Jump** seeks to that time. **Clip** opens a replay tab and asks Twitch to open its clip editor. Sign in to Twitch first. If the channel allows clips but the editor stays closed, use Twitch’s Clip button at the indicated time. Only you can publish the clip.

The **GitHub** button in the panel footer opens this repository. You can also find it in **Settings → Updates & help**.

</details>

## Data and controls

You can read the chart without an account. StreamPulse requests aggregate activity for the channel or video you open. Notes and saved pictures stay in your browser. If you previously linked an account, bookmarks are saved to it. On Chrome, Brave and Edge, watched moments sync only if you enable history sync.

[Privacy policy](https://streampulse.stream/privacy) · [Support](https://streampulse.stream/support)

## Build from source

Use Node.js 22.12 or later in the 22.x series to match the CI environment.

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm ci --ignore-scripts
npm run build:packages
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick `dist/`. It reads the hosted API by default, so you don't need a backend.

After rebuilding, choose **Reload** on the same extension at `chrome://extensions` and refresh open Twitch tabs. Keep using the same unpacked folder to preserve local data. Check **Settings → Updates & help** for the installed version. A local build and a store install can have different features.

For a translation change, edit the [bundled interface strings](src/shared/translations/) and check the [language tests](tests/uiLanguage.test.ts). The [store name and summary](public/_locales/) are managed separately.

Run `npm run typecheck`, `npm test` and `npm run test:e2e:mocked` for the extension. To run the [website](streampulse-web/), switch to `streampulse-web/` and run `npm ci --ignore-scripts` followed by `npm run dev`.

<details>
<summary>What's in this repo</summary>

| Path | What |
|------|------|
| [`src/`](src/) | Pulse panel, content script and service worker |
| [`streampulse-web/`](streampulse-web/) | Analytics Hub, Moments, Help and legal pages |
| [`packages/`](packages/) | Shared `@streampulse/*` TypeScript packages |
| [`docs/`](docs/) | Extension and website specs |
| [`store/`](store/) | Store listings, icons, screenshots |

The backend that collects chat is a separate private repo. This one talks to it only over the public API.

</details>

## Ways to help

- [Suggest a wallpaper](../../issues/new?template=wallpaper.yml) with a sketch or screenshot and a sentence about the design.
- Review a README translation and suggest a more natural phrase.
- [Report a bug](../../issues/new?template=bug_report.yml) with steps to reproduce it and a screenshot with personal details hidden.

For a bug report, include the browser, extension version, whether you were watching live or a replay, and what happened after the click. Remove private account details from screenshots.

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues privately, as described in [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE). Not affiliated with Twitch.
