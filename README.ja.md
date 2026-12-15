<p align="center">
  <img src="docs/readme/chorus.svg" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <b>日本語</b> · <a href="README.zh-TW.md">繁體中文</a>
</p>

<p align="center">
  <strong>Twitchチャットの盛り上がりをリアルタイムで確認し、VODでその場面にジャンプ。</strong><br>
  Chrome、Edge、Firefox 向けのオープンソースのブラウザ拡張機能です。
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="Chrome に追加" src="docs/readme/chrome.svg" width="124" height="40"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="Edge 版を入手" src="docs/readme/edge.svg" width="124" height="40"></a>
  <a href="https://addons.mozilla.org/firefox/addon/streampulse/"><img alt="Firefox 版を入手" src="docs/readme/firefox.svg" width="124" height="40"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream/ja">ウェブサイト</a> ·
  <a href="https://streampulse.stream/analytics">Analytics Hub</a> ·
  <a href="https://streampulse.stream/help">ヘルプ</a> ·
  <a href="https://streampulse.stream/discord">Discord</a> ·
  <a href="CONTRIBUTING.md">開発に参加する</a>
</p>

**ストア公開版** は [0.3.0](https://github.com/Aron-Chu/streamclone-pulse/releases/tag/v0.3.0) です。0.3.1 はローカルでテスト中です。

![ライブ配信のチャートと6種類のエモートを表示したアーカイブのシーン](docs/readme/live-and-replay.png)

開発中の 0.3.1 の画面です。サンプルデータを使用しています。

[Twitchで盛り上がった場面を探す](https://streampulse.stream/ja/guides/find-twitch-moments) · [時刻を指定してVODのリンクを作る](https://streampulse.stream/ja/guides/twitch-vod-timestamps)

## できること

- **Pulseチャート:** 視聴者数、チャット、エモートの動きを1分ごとに表示。ライブ配信でもVODでも使えます。7TVエモートにも対応。
- **トップモーメント** では、チャットが盛り上がった場面を確認できます。画像が取得できた場合は、そのときの画面も表示されます。
- **リプレイ** では、記録済みの配信にアーカイブが残っていれば、気になる場面を選んでその時点まで移動できます。
- **Analytics Hub:** StreamPulseが記録しているチャンネルのチャット統計を [streampulse.stream/analytics](https://streampulse.stream/analytics) で見られます。インストール不要です。

記録できている範囲はチャンネルによって異なります。データが欠けている部分は、推測で埋めずに欠けているまま表示します。

## インストール

お使いのブラウザのストアから入手してください（上のボタン）。BraveではChromeウェブストアを使います。インストールしたらTwitchのチャンネルを開き、チャット上部の **Chat / Pulse** を切り替えます。

0.3.1 の **移動** は選んだ場面に移動します。**クリップ** はTwitchのクリップ編集画面を開こうとします。Twitchへのログインと、チャンネルでのクリップ作成許可が必要です。公開するかどうかは自分で決められます。

## 0.3.1 で表示言語を変える

Pulse の歯車から **パネル → 言語 / Language** を開きます。設定で「日本語」を検索することもできます。ブラウザの設定に従うか、English、Español、Português (Brasil)、日本語、繁體中文から選びます。ライブ統計、配信のまとめ、主な設定と試用画面にすぐ反映されます。一部の詳細設定やメッセージは英語です。

## サポーターのスタイルを試す

**サポーター → スタイルを試す** で試用を開始せずにプレビューできます。**7日間無料で試す** を押し、スタイルを選んで **スタイルを適用** を押します。終了日時はカードに表示され、開始日時はこのブラウザのプロファイルに保存されます。終了すると通常の外観に戻り、引き続きプレビューできます。カード登録、請求、自動更新、公開チャットバッジはありません。購入は現在できません。

## プライバシー

チャートはアカウントなしで利用でき、1分ごとの集計を表示します。メモと保存した画像はブラウザに残ります。以前にアカウントを連携している場合、ブックマークはそのアカウントに保存されます。Chrome、Brave、Edgeでは、履歴の同期をオンにすると視聴したシーンがStreamPulseに同期されます。詳しくは[プライバシーポリシー](https://streampulse.stream/privacy)（英語）をご覧ください。

## ソースからビルド

CI と同じ Node.js 22.x 系（22.12 以降）をお使いください。

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm ci --ignore-scripts
npm run build:packages
npm run build
```

`chrome://extensions` を開き、**デベロッパー モード**をオンにして **パッケージ化されていない拡張機能を読み込む** をクリックし、`dist/` を選びます。標準ではStreamPulseの公開APIを使うので、バックエンドを用意する必要はありません。

拡張機能のテストには `npm test` を使います。[ウェブサイト](streampulse-web/)を起動するには `streampulse-web/` に移動し、`npm ci --ignore-scripts`、`npm run dev` の順に実行します。

<details>
<summary>このリポジトリの中身</summary>

| パス | 内容 |
|------|------|
| [`src/`](src/) | 拡張機能本体: Pulseパネル、コンテンツスクリプト、Service Worker |
| [`streampulse-web/`](streampulse-web/) | ウェブサイト: Analytics Hub、Moments、ヘルプ、規約などのページ |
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
