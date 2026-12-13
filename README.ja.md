<p align="center">
  <img src="store/cws/icons/icon128.png" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <b>日本語</b> · <a href="README.zh-TW.md">繁體中文</a>
</p>

<p align="center">
  Twitchチャットの盛り上がりをリアルタイムでグラフにする、無料でオープンソースのブラウザ拡張機能です。<br>
  チャットが沸いた瞬間を見つけて、その場面へすぐジャンプできます。
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="Chrome に追加" src="https://img.shields.io/badge/Chrome-Chrome%20%E3%81%AB%E8%BF%BD%E5%8A%A0-8b5cf6?style=flat-square&logo=googlechrome&logoColor=white&labelColor=18181b"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="Edge 版を入手" src="https://img.shields.io/badge/Edge-%E5%85%A5%E6%89%8B-8b5cf6?style=flat-square&logo=microsoftedge&logoColor=white&labelColor=18181b"></a>
  <a href="https://addons.mozilla.org/firefox/addon/streampulse/"><img alt="Firefox 版を入手" src="https://img.shields.io/badge/Firefox-%E5%85%A5%E6%89%8B-8b5cf6?style=flat-square&logo=firefoxbrowser&logoColor=white&labelColor=18181b"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream">ウェブサイト</a> ·
  <a href="https://streampulse.stream/analytics">Hub</a> ·
  <a href="https://streampulse.stream/help">ヘルプ</a> ·
  <a href="https://streampulse.stream/discord">Discord</a>
</p>

https://github.com/user-attachments/assets/5f5d6bfb-9f8f-489c-bc3d-135613cf1e52

## できること

- **Pulseチャート:** 視聴者数、チャット、エモートの動きを1分ごとに表示。ライブ配信でもVODでも使えます。7TVエモートにも対応。
- **トップモーメント:** 配信の中でチャットが最も盛り上がった場面を、そのときの画面の1コマ付きで表示します。
- **VODでジャンプ:** 過去の配信でモーメントをクリックすると、プレイヤーがその場面へ移動します。
- **Hub:** StreamPulseが記録しているチャンネルのチャット統計を [streampulse.stream/analytics](https://streampulse.stream/analytics) で見られます。インストール不要です。

記録できている範囲はチャンネルによって異なります。データが欠けている部分は、推測で埋めずに欠けているまま表示します。

## インストール

お使いのブラウザのストアから入手してください（上のボタン）。BraveではChromeウェブストアを使います。インストールしたらTwitchのチャンネルを開き、チャット上部の **Chat / Pulse** を切り替えます。

## プライバシー

アカウントは不要です。表示されるのは1分ごとの集計だけで、チャットの本文や、誰が何を言ったかは表示されません。広告やトラッキングのためのCookieは使いません。メモと保存した画像はお使いのブラウザの中に残ります。以前にアカウントを連携している場合、ブックマークはそのアカウントに保存されます。また、履歴の同期をオンにすると、視聴したシーンがStreamPulseに同期されます（Chrome、Brave、Edge）。詳しくは[プライバシーポリシー](https://streampulse.stream/privacy)（英語）をご覧ください。

## ソースからビルド

Node 20.19以上、または22.12以上が必要です。

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm install
npm run build:packages
npm run build
```

`chrome://extensions` を開き、**デベロッパー モード**をオンにして **パッケージ化されていない拡張機能を読み込む** をクリックし、`dist/` を選びます。標準ではStreamPulseの公開APIを使うので、バックエンドを用意する必要はありません。

テストは `npm test` で実行します。ウェブサイトは [`streampulse-web/`](streampulse-web/) にあります（そのフォルダで `npm run dev`）。

<details>
<summary>このリポジトリの中身</summary>

| パス | 内容 |
|------|------|
| [`src/`](src/) | 拡張機能本体: Pulseパネル、コンテンツスクリプト、Service Worker |
| [`streampulse-web/`](streampulse-web/) | ウェブサイト: Hub、Moments、ヘルプ、規約などのページ |
| [`packages/`](packages/) | 共有の `@streampulse/*` TypeScriptパッケージ |
| [`docs/`](docs/) | 拡張機能とウェブサイトの仕様書（英語） |
| [`store/`](store/) | ストアの掲載情報、アイコン、スクリーンショット |

チャットを集めるバックエンドは、別の非公開リポジトリです。このリポジトリとは公開APIだけでやり取りします。

</details>

## 協力できること

- スケッチかスクリーンショットに短い説明を添えて、[壁紙を提案する](../../issues/new?template=wallpaper.yml)。
- README の翻訳を読み、より自然な表現を提案する。
- 再現手順と個人情報を隠したスクリーンショットを添えて、[不具合を報告する](../../issues/new?template=bug_report.yml)。

IssueやPull Requestを歓迎します。まずは [CONTRIBUTING.md](CONTRIBUTING.md)（英語）をお読みください。セキュリティ上の問題は、[SECURITY.md](SECURITY.md) に書かれた方法で非公開でご報告ください。

## ライセンス

[Apache-2.0](LICENSE)。Twitchとは提携していません。

---

<sub>この文書は[英語版README](README.md)の翻訳です。内容が異なる場合は英語版が優先されます。</sub>
