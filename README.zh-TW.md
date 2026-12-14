<p align="center">
  <img src="docs/readme/chorus.svg" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.ja.md">日本語</a> · <b>繁體中文</b>
</p>

<p align="center">
  <strong>即時查看 Twitch 聊天室的熱度，在 VOD 中跳到討論最熱烈的片段。</strong><br>
  適用於 Chrome、Edge 和 Firefox 的開源擴充功能。
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="加到 Chrome" src="docs/readme/chrome.svg" width="124" height="40"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="取得 Edge 版" src="docs/readme/edge.svg" width="124" height="40"></a>
  <a href="https://addons.mozilla.org/firefox/addon/streampulse/"><img alt="取得 Firefox 版" src="docs/readme/firefox.svg" width="124" height="40"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream/zh-tw">網站</a> ·
  <a href="https://streampulse.stream/analytics">Analytics Hub</a> ·
  <a href="https://streampulse.stream/help">說明</a> ·
  <a href="https://streampulse.stream/discord">Discord</a> ·
  <a href="CONTRIBUTING.md">參與貢獻</a>
</p>

**商店版本** 為 [0.3.0](https://github.com/Aron-Chu/streamclone-pulse/releases/tag/v0.3.0)，0.3.1 仍在本機測試中。

![直播聊天室統計圖與顯示六個表情符號的實況回顧](docs/readme/live-and-replay.png)

這是 0.3.1 測試版的畫面，使用範例資料。

[尋找 Twitch 精彩時刻](https://streampulse.stream/zh-tw/guides/find-twitch-moments) · [建立指定時間的實況存檔連結](https://streampulse.stream/zh-tw/guides/twitch-vod-timestamps)

## 功能

- **Pulse 圖表：** 每分鐘的觀眾數、聊天訊息與表情符號使用量，實況和 VOD 都能看。支援 7TV 表情符號。
- **精彩時刻** 會標出聊天室討論最熱烈的時間點。若有當下的畫面，也會一併顯示。
- **回放** 時，如果 StreamPulse 收錄的實況仍有 VOD，就能點選精彩時刻跳到該片段。
- **Analytics Hub：** 在 [streampulse.stream/analytics](https://streampulse.stream/analytics) 查看 StreamPulse 收錄頻道的聊天統計，不用安裝。

收錄範圍依頻道而異。資料有缺口時，StreamPulse 會直接標出缺口，不會用猜的。

## 安裝

從你的瀏覽器商店安裝（上方按鈕）。Brave 使用 Chrome 線上應用程式商店。接著打開任一 Twitch 頻道，在聊天室上方切換 **Chat / Pulse**。

在 0.3.1 中，**跳轉** 會跳到選取的時間。**剪輯** 會嘗試開啟 Twitch 的剪輯編輯器。你必須先登入 Twitch，且該頻道須允許剪輯。是否發布由你決定。

## 在 0.3.1 切換顯示語言

點選 Pulse 的齒輪，開啟 **面板 → 語言 / Language**，也可以在設定中搜尋「繁體中文」。選擇跟隨瀏覽器，或指定 English、Español、Português (Brasil)、日本語、繁體中文。直播統計、重播摘要、主要設定與試用畫面會立即更新。部分進階控制項和訊息仍以英文顯示。

## 試用贊助者外觀

在 **贊助者** 中點選 **預覽外觀** 不會開始計時。點選 **免費試用 7 天**，選好樣式後按 **套用外觀**。卡片會顯示試用期限，開始時間會儲存在此瀏覽器設定檔。到期後面板回復原本外觀，仍可在設定中預覽。試用無須綁卡、不收費、不自動續訂，也不會授予公開聊天徽章。目前尚未開放購買。

## 隱私

無須帳號就能使用圖表查看每分鐘的統計數字。筆記和儲存的圖片會留在瀏覽器裡。如果你已連結帳號，書籤會存在該帳號中。在 Chrome、Brave 和 Edge 上開啟歷史紀錄同步後，看過的時刻也會同步到 StreamPulse。詳情請見[隱私權政策](https://streampulse.stream/privacy)（英文）。

## 從原始碼建置

請使用與 CI 相同的 Node.js 22.x 系列（22.12 或更新版本）。

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm ci --ignore-scripts
npm run build:packages
npm run build
```

開啟 `chrome://extensions`，打開**開發人員模式**，按一下**載入未封裝項目**，然後選擇 `dist/`。預設會使用 StreamPulse 的公開 API，所以不需要自己架設後端。

執行 `npm test` 測試擴充功能。若要啟動[網站](streampulse-web/)，請切換到 `streampulse-web/`，依序執行 `npm ci --ignore-scripts` 和 `npm run dev`。

<details>
<summary>這個儲存庫裡有什麼</summary>

| 路徑 | 內容 |
|------|------|
| [`src/`](src/) | 擴充功能本體：Pulse 面板、內容腳本、Service Worker |
| [`streampulse-web/`](streampulse-web/) | 網站：Analytics Hub、Moments、說明與法律頁面 |
| [`packages/`](packages/) | 共用的 `@streampulse/*` TypeScript 套件 |
| [`docs/`](docs/) | 擴充功能與網站的規格文件（英文） |
| [`store/`](store/) | 商店資訊、圖示、螢幕截圖 |

負責收集聊天資料的後端是另一個私有儲存庫。這個儲存庫只透過公開 API 與它溝通。

</details>

## 如何幫忙

- 附上草圖或螢幕截圖，用一句話描述設計，[提出桌布構想](../../issues/new?template=wallpaper.yml)。
- 校閱 README 的譯文，建議更自然的說法。
- 附上重現步驟和已遮住個人資料的螢幕截圖，[回報問題](../../issues/new?template=bug_report.yml)。

歡迎提出 Issue 和 Pull Request。請先閱讀 [CONTRIBUTING.md](CONTRIBUTING.md)（英文）。安全性問題請依照 [SECURITY.md](SECURITY.md) 的說明私下回報。

## 授權

[Apache-2.0](LICENSE)。與 Twitch 無關聯。

---

<sub>本文件翻譯自[英文版 README](README.md)，如有出入，以英文版為準。</sub>
