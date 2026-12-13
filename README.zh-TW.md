<p align="center">
  <img src="store/cws/icons/icon128.png" width="64" height="64" alt="">
</p>

<h1 align="center">StreamPulse</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.ja.md">日本語</a> · <b>繁體中文</b>
</p>

<p align="center">
  免費、開源的瀏覽器擴充功能，即時把 Twitch 聊天室畫成圖表。<br>
  看出聊天室什麼時候炸開，直接跳到那個時刻。
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg"><img alt="加到 Chrome" src="https://img.shields.io/badge/Chrome-%E5%8A%A0%E5%88%B0%20Chrome-8b5cf6?style=flat-square&logo=googlechrome&logoColor=white&labelColor=18181b"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/streampulse-twitch-chat-/cnakgkalmjbhelabgjkbinlgjeflebjd"><img alt="取得 Edge 版" src="https://img.shields.io/badge/Edge-%E5%8F%96%E5%BE%97-8b5cf6?style=flat-square&logo=microsoftedge&logoColor=white&labelColor=18181b"></a>
  <a href="https://addons.mozilla.org/firefox/addon/streampulse/"><img alt="取得 Firefox 版" src="https://img.shields.io/badge/Firefox-%E5%8F%96%E5%BE%97-8b5cf6?style=flat-square&logo=firefoxbrowser&logoColor=white&labelColor=18181b"></a>
</p>

<p align="center">
  <a href="https://streampulse.stream">網站</a> ·
  <a href="https://streampulse.stream/analytics">Hub</a> ·
  <a href="https://streampulse.stream/help">說明</a> ·
  <a href="https://streampulse.stream/discord">Discord</a>
</p>

https://github.com/user-attachments/assets/5f5d6bfb-9f8f-489c-bc3d-135613cf1e52

## 功能

- **Pulse 圖表：** 每分鐘的觀眾數、聊天訊息與表情符號使用量，實況和 VOD 都能看。支援 7TV 表情符號。
- **精彩時刻：** 一場實況裡聊天室最熱烈的高峰，附上當下畫面的截圖。
- **在 VOD 裡跳轉：** 在過去的實況中點一下某個時刻，播放器就會跳到那裡。
- **Hub：** 在 [streampulse.stream/analytics](https://streampulse.stream/analytics) 查看 StreamPulse 收錄頻道的聊天統計，不用安裝。

收錄範圍依頻道而異。資料有缺口時，StreamPulse 會直接標出缺口，不會用猜的。

## 安裝

從你的瀏覽器商店安裝（上方按鈕）。Brave 使用 Chrome 線上應用程式商店。接著打開任一 Twitch 頻道，在聊天室上方切換 **Chat / Pulse**。

## 隱私

不需要帳號。你看到的是每分鐘的統計數字，不會看到聊天原文，也不會看到誰說了什麼。不使用廣告或追蹤 Cookie。筆記和儲存的圖片會留在你的瀏覽器裡。如果你之前連結過帳號，書籤會存在該帳號中；開啟歷史紀錄同步後，看過的時刻也會同步到 StreamPulse（Chrome、Brave 和 Edge）。詳情請見[隱私權政策](https://streampulse.stream/privacy)（英文）。

## 從原始碼建置

需要 Node 20.19 以上，或 22.12 以上。

```bash
git clone https://github.com/Aron-Chu/streamclone-pulse.git
cd streamclone-pulse
npm install
npm run build:packages
npm run build
```

開啟 `chrome://extensions`，打開**開發人員模式**，按一下**載入未封裝項目**，然後選擇 `dist/`。預設會使用 StreamPulse 的公開 API，所以不需要自己架設後端。

用 `npm test` 執行測試。網站程式碼在 [`streampulse-web/`](streampulse-web/)（在該資料夾內執行 `npm run dev`）。

<details>
<summary>這個儲存庫裡有什麼</summary>

| 路徑 | 內容 |
|------|------|
| [`src/`](src/) | 擴充功能本體：Pulse 面板、內容腳本、Service Worker |
| [`streampulse-web/`](streampulse-web/) | 網站：Hub、Moments、說明與法律頁面 |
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
