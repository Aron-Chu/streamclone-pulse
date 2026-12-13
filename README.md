<p align="center">
  <img src="store/cws/icons/icon128.png" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <b>English</b> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.ja.md">日本語</a> · <a href="README.zh-TW.md">繁體中文</a>
</p>

<p align="center">
  A free, open-source browser extension that charts Twitch chat as it happens.<br>
  See when chat explodes, then jump straight to that moment.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="Add to Chrome" src="https://img.shields.io/badge/Chrome-Add%20to%20Chrome-8b5cf6?style=flat-square&logo=googlechrome&logoColor=white&labelColor=18181b"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="Get it for Edge" src="https://img.shields.io/badge/Edge-Get%20it-8b5cf6?style=flat-square&logo=microsoftedge&logoColor=white&labelColor=18181b"></a>
  <a href="https://addons.mozilla.org/en-US/firefox/addon/streampulse/"><img alt="Get it for Firefox" src="https://img.shields.io/badge/Firefox-Get%20it-8b5cf6?style=flat-square&logo=firefoxbrowser&logoColor=white&labelColor=18181b"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream">Website</a> ·
  <a href="https://streampulse.stream/analytics">Hub</a> ·
  <a href="https://streampulse.stream/help">Help</a> ·
  <a href="https://streampulse.stream/discord">Discord</a>
</p>

https://github.com/user-attachments/assets/5f5d6bfb-9f8f-489c-bc3d-135613cf1e52

## What it does

- **Pulse chart:** viewers, chat and emote activity per minute, live and on VODs. 7TV emotes included.
- **Top moments:** the biggest chat spikes in a stream, with a frame of what was on screen.
- **Jump in VOD:** click a moment on a past broadcast and the player goes there.
- **The Hub:** chat stats for tracked channels at [streampulse.stream/analytics](https://streampulse.stream/analytics). No install.

Coverage varies by channel. When there's a gap, StreamPulse shows the gap instead of guessing.

## Install

Get it from the store for your browser (buttons above). Brave uses the Chrome Web Store. Then open a Twitch channel and flip **Chat / Pulse** at the top of chat.

## Privacy

No account needed. You see per-minute totals, never raw chat messages or who said what. No ad or tracking cookies. Notes and saved pictures stay in your browser. With a previously linked account, bookmarks are stored with that account, and moments you watched sync to StreamPulse if you turn on history sync (Chrome, Brave and Edge). Details: [privacy policy](https://streampulse.stream/privacy).

## Build from source

Needs Node 20.19+ or 22.12+.

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm install
npm run build:packages
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick `dist/`. It reads the hosted API by default, so you don't need a backend.

Run the tests with `npm test`. The website lives in [`streampulse-web/`](streampulse-web/) (`npm run dev` inside it).

<details>
<summary>What's in this repo</summary>

| Path | What |
|------|------|
| [`src/`](src/) | The extension: Pulse panel, content script, service worker |
| [`streampulse-web/`](streampulse-web/) | The website: Hub, Moments, Help, legal pages |
| [`packages/`](packages/) | Shared `@streampulse/*` TypeScript packages |
| [`docs/`](docs/) | Extension and website specs |
| [`store/`](store/) | Store listings, icons, screenshots |

The backend that collects chat is a separate private repo. This one talks to it only over the public API.

</details>

## Ways to help

- [Suggest a wallpaper](../../issues/new?template=wallpaper.yml) with a sketch or screenshot and a sentence about the design.
- Review a README translation and suggest a more natural phrase.
- [Report a bug](../../issues/new?template=bug_report.yml) with steps to reproduce it and a screenshot with personal details hidden.

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues privately, as described in [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE). Not affiliated with Twitch.
