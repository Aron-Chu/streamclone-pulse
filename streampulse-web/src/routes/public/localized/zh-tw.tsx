import { Link } from 'react-router-dom'
import { HELP_PATH, PRIVACY_PATH, TERMS_PATH } from '../../../lib/externalLinks'
import { HubLink, LocalizedLanding, LocalizedMomentsGuide, LocalizedTimestampsGuide } from './LocalizedPages'
import type { LocalizedSiteContent } from './localizedContent'

/** Traditional Chinese in Taiwan usage (實況, 實況主, 聊天室), which most Chinese-language Twitch viewers read. */
const IN_ENGLISH = '（英文）'

const content: LocalizedSiteContent = {
  locale: 'zh-TW',
  inEnglish: IN_ENGLISH,
  chrome: {
    locale: 'zh-TW',
    homePath: '/zh-tw',
    skipLink: '跳到主要內容',
    search: { label: '搜尋實況主或遊戲', words: '實況主或遊戲', failed: '搜尋載入失敗，再試一次' },
    homeLabel: 'StreamPulse 首頁',
    tagline: '免費的 Twitch 聊天室與表情符號統計。與 Twitch 無關聯。',
    discordLabel: '加入 StreamPulse 的 Discord（在新分頁開啟）',
    menu: '選單',
    close: '關閉',
    closeMenu: '關閉選單',
    mainNavLabel: '主要',
    menuPagesLabel: '頁面',
    menuInfoLabel: '網站資訊',
    footerNavLabel: '頁尾',
    demo: {
      beats: ['聊天室沸騰', 'Pulse 標出高峰', '精彩時刻', '選一段，按下 Jump', '從稍早處播放'],
      caps: ['實況中發生了精彩的一幕，聊天室湧入大量訊息。', '1:37:00 時，每分鐘訊息數暴增，圖表上出現高峰。', '查看反應最熱烈的片段，以及當時使用的表情符號。', '點開精彩時刻，卡片會顯示時間和聊天室的反應。', '影片會跳到精彩時刻的前幾秒。'],
      steps: '示範步驟',
      replay: '重新播放',
      video: {
        label: 'StreamPulse 面板在 Twitch 聊天室旁：更換背景、標出聊天室訊息暴增的那一分鐘，接著那個時刻變成一段剪輯。',
        play: '播放影片',
        pause: '暫停影片',
      },
    },
    preferences: {
      title: '網站分析偏好設定',
      description: '若你同意，我們會將公開頁面的類別，以及點擊安裝或開啟 Hub 按鈕的次數匿名傳送給 PostHog，用來改善網站。部分公開摘要只記錄為頻道摘要或實況回顧，部分工具和指南也只記錄類別，不會傳送頻道名稱或實況 ID。成功建立時間戳連結時只記錄次數，不會傳送連結或時間戳。複製連結後，你可以選擇開啟只有一道問題的意見表單。PostHog 會統計開啟、關閉和送出表單的次數。只有送出時才會傳送「是」或「還沒」的回答、工具類別和避免重複計算的暫時提交 ID。帳戶頁面、其他分析頁面和你在 Twitch 的觀看活動都不在記錄範圍內。我們不使用 Cookie、工作階段錄影或個人檔案。',
      blocked: '瀏覽器要求網站不要追蹤，因此網站分析已關閉。',
      unavailable: '選用的網站分析目前無法使用，已關閉。',
      on: '匿名網站分析已開啟，隨時可以關閉。',
      off: '匿名網站分析已關閉。',
      allow: '允許匿名網站分析',
      disable: '關閉網站分析',
      decline: '維持關閉',
      note: '你的選擇會儲存在這個瀏覽器中。關閉後將停止傳送新事件，但無法收回已送出的事件。',
      policy: '閱讀隱私權政策（英文）',
    },
    footerGroups: { explore: '探索', extension: '擴充功能', help: '說明', legal: '條款與設定' },
    navLabels: {
      '/guides': '指南',
      '/analytics': 'Hub',
      '/analytics/emotes': '表情符號',
      '/analytics/moments': '精彩時刻',
      [HELP_PATH]: '說明',
      '/recaps': '實況回顧',
      '/status': '服務狀態',
      '/docs': '開發者',
      '/changelog': '更新紀錄',
      [PRIVACY_PATH]: '隱私權',
      [TERMS_PATH]: '使用條款',
    },
    installLong: store => `將 StreamPulse 加到 ${store}`,
    installShort: store => `加到 ${store}`,
  },
  landing: {
    headlineLead: '找出\u200B聊天室\u200B',
    headlineAccent: '真正\u200B炸開的 Twitch 時刻。',
    lead: '我們追蹤的 Twitch 頻道，每分鐘的聊天室、表情符號與精彩時刻。',
    tickerLabel: '最新的表情符號與頻道快照',
    trendingEmotes: '熱門表情符號',
    trendingChannels: '熱門頻道',
    tickerPause: ticker => `暫停${ticker}`,
    tickerPlay: ticker => `播放${ticker}`,
    tryLabel: '試試看',
    liveChannelLabel: (name, viewers) => `${name}，實況中，${viewers} 位觀眾`,
    openHub: '開啟 Hub',
    desktopNote: (chrome, edge, firefox) => <>適用於 {chrome}、{edge} 與 {firefox} 的桌面擴充功能</>,
    scrollCue: '看看擴充功能在 Twitch 聊天室旁的樣子',
    pausedNote: '閱讀時已暫停',
    demoTitle: '在 Twitch 聊天室旁看看',
    demoSample: '範例資料・20 秒影片',
    demoText: '這是擴充功能面板在一場虛構實況上的樣子。數字只是用來說明介面，並不是真的實況。動態背景屬於尚未開放的付費方案 Supporter，剪輯工具 Momentsnip 與 Tiltup 仍在開發中。影片只有英文；擴充功能的主要操作有繁體中文。',
    demoFallback: '一段 20 秒的影片，介紹擴充功能在 Twitch 聊天室旁的樣子：更換面板背景、標出聊天室訊息暴增的那一分鐘，接著那個時刻變成一段剪輯。當這個區塊出現在畫面上且 JavaScript 已啟用時就會播放。',
    aboutTitle: 'StreamPulse 是什麼？',
    aboutText: 'StreamPulse 會在我們追蹤的頻道上，每分鐘計算 Twitch 聊天室的訊息與最常用的表情符號（包含 7TV），並標出聊天室突然熱烈起來的時刻。',
    aboutWays: '想查某個頻道，打開這個網站的 Hub 就行，不用安裝任何東西。想邊看實況邊看數字，就加裝適用於 Chrome、Edge 或 Firefox 的免費桌面擴充功能，它會在 Twitch 聊天室旁加上 Pulse 面板。',
    guidesTitle: '中文教學',
    englishNote: '這個頁面、兩篇教學和擴充功能的主要操作是繁體中文。Hub、公開的頻道介紹、說明頁和擴充功能的一部分目前仍是英文。',
    timestampsGuide: '建立從指定時間開始播放的 Twitch VOD 連結',
    momentsGuide: '找出並收藏聊天室反應熱烈的時刻',
  },
  timestamps: {
    title: 'Twitch VOD 時間戳連結',
    builderIntro: '貼上 VOD 連結和播放器顯示的時間。兩者都只會留在你的瀏覽器裡。',
    builder: {
      sectionLabel: '時間戳連結產生器',
      videoLabel: 'Twitch VOD 連結或影片 ID',
      videoHelp: '請使用過去實況的 /videos/ 連結，不是頻道或剪輯的連結。',
      timeLabel: '開始時間',
      timeHelp: '可輸入 h:mm:ss、m:ss、整數秒數或 1h23m45s。留空就使用連結裡原本的時間。輸入 0 則從頭開始播放。',
      videoError: '請輸入 Twitch 過去實況的連結（twitch.tv/videos/ 後面接影片 ID），或只輸入數字 ID。正在直播的頻道連結和剪輯連結不一樣。',
      timeError: '請以整數秒數輸入開始時間，例如 1:23:45、23:45、5025 或 1h23m45s。用冒號分隔時，秒數和中間的分鐘數都必須小於 60。',
      submit: '產生連結',
      resultLabel: '你的時間戳連結',
      resultTitle: time => `連結會從 ${time} 開始播放`,
      outputLabel: '帶時間戳的 Twitch 連結',
      copy: '複製連結',
      open: '在 Twitch 開啟',
      copied: '已複製連結。',
      copyFailed: '這裡無法複製。連結已經選取，請用瀏覽器或鍵盤複製。',
      resultNote: '格式正確的連結，仍可能指向已刪除、未公開、限訂閱者觀看，或長度不夠的影片。分享之前，請先在 Twitch 開啟確認。',
    },
    retentionTitle: 'Twitch VOD 會保留多久？',
    retention: [
      '通常是 7 天。聯盟實況主是 14 天，合作夥伴、Prime 和 Turbo 使用者是 60 天。只有在開台前就開啟「儲存過去的實況」，Twitch 才會保存實況。實況主也可能提早刪除影片或限制觀看。',
      '儲存連結並不會保存影片，這個產生器也不會檢查影片是否還在。如果影片已經消失，連結無法把它找回來。可以問問實況主有沒有留備份。',
    ],
    retentionSource: '最新規定請見',
    twitchVodGuide: 'Twitch 的隨選視訊說明。',
    howTitle: '時間戳連結的運作方式',
    how: <>要連到 Twitch 過去實況的某個時間點，在網址後面加上 <code>?t=</code> 和時間即可。例如 <code>twitch.tv/videos/<var>影片ID</var>?t=1h23m45s</code> 會從 1 小時 23 分 45 秒開始播放。如果網址已經有查詢參數，就改用 <code>&amp;t=</code>。如果已經有 <code>t</code> 參數，就直接替換它的值。如果網址有 <code>#</code> 和後面的文字，請把時間戳放在 <code>#</code> 前面。</>,
    shareTip: '已經在 Twitch 上看這個 VOD 了嗎？它的「分享」按鈕也可以從你選的秒數開始分享。',
    whichTimeTitle: '要輸入哪個時間',
    whichTime: [
      '請用 Twitch 播放器顯示的已播放時間：1:23:45 代表從這個 VOD 開頭算起 1 小時 23 分 45 秒。像「晚上 8:15」這樣的時鐘時間，無法指出影片裡的位置。',
      '是在 StreamPulse 上找到這個時刻的嗎？有重播按鈕的話就用它。實況當下的時間和 VOD 的時間可能不同，這個產生器不會幫你對齊。',
    ],
    checkTitle: '分享前先檢查連結',
    checkSteps: [
      '打開正確實況主的 VOD。',
      '確認你要分享的對象看得到。',
      '確認時間沒有超過 VOD 的長度。',
      '打開最後的連結，看幾秒鐘確認畫面沒錯。',
    ],
    exploreHub: '瀏覽我們追蹤的頻道',
    relatedLabel: '相關教學與說明',
    relatedMoments: '找出並收藏精彩時刻',
    relatedHelp: 'StreamPulse 說明',
    sourceNote: '過去實況的規定於 2026 年 12 月 25 日確認，分享說明於 2026 年 11 月 30 日確認。',
    twitchShareGuide: 'Twitch 分享實況的說明',
  },
  moments: {
    title: '找出並收藏 Twitch 聊天室反應熱烈的時刻',
    intro: '想補看實況或回顧一場長實況時，聊天室的反應是很好的線索。從測得的高峰開始，看看前後發生了什麼，再把值得回味的時刻存起來。',
    example: {
      title: '你會從哪裡開始看？',
      steps: [
        <><strong>找出高峰。</strong>2026 年 12 月 17 日，xQc 的聊天室從每分鐘約 250 則訊息增加到 899 則，大約在開台後 1 小時 27 分。</>,
        <><strong>檢查空缺。</strong>圖表上的空缺代表那段時間沒有測量，所以可能漏掉更大的反應。</>,
        <><strong>打開 VOD。</strong>提早約 15 秒開始看，才看得到前面發生了什麼。VOD 的時間可能有幾秒誤差。如果 VOD 已經消失，圖表仍會顯示聊天室何時暴增，但已經沒有影片可看，也沒有東西可連結。</>,
        <><strong>分享出去。</strong>把影片連結和播放器上的時間填入<Link to="/zh-tw/guides/twitch-vod-timestamps">連結產生器</Link>。</>,
      ],
      findChannel: '尋找我們追蹤的頻道',
      caption: 'xQc · 2026 年 12 月 17 日（UTC）',
      figureNote: '最長的線標出高峰。刻度顯示的是實況時間，不是聊天室的熱絡程度。',
    },
    tocLabel: '本頁內容',
    toc: {
      coverage: '確認追蹤範圍',
      data: '數字代表什麼',
      review: '回看時刻',
      save: '保存脈絡',
      editor: '剪輯者流程',
      questions: '常見問題',
    },
    coverage: {
      title: '1. 從我們追蹤的實況開始',
      paragraphs: [
        <>安裝 StreamPulse，打開 Twitch 頻道或 VOD。用聊天室旁的 Chat / Pulse 切換開啟面板。你也可以從<HubLink>公開 Hub</HubLink>{IN_ENGLISH}開始。</>,
        '看看資料旁顯示的追蹤範圍和更新時間。有測量但很安靜的一分鐘、收集中斷的空檔，以及沒有聊天室測量的實況，意思都不一樣。單看觀眾人數，並不能證明聊天室有反應。',
        '只有 StreamPulse 追蹤過的實況才有回顧。安裝擴充功能，並不會補回任何舊 VOD 缺少的紀錄。沒有測量紀錄時，請直接看 Twitch 的 VOD，自己記下時間。',
      ],
    },
    data: {
      title: 'StreamPulse 的聊天室統計測量什麼',
      items: [
        { term: '聊天室訊息。', text: '訊息數描述的是測量區間內的活躍程度，不是有多少不同的人發言。觀眾數是另一項指標：觀眾多不代表聊天室很熱絡。' },
        { term: '表情符號使用次數。', text: '一則訊息可能包含好幾個表情符號，所以表情符號的使用次數可能比訊息數還多。一波表情符號刷屏需要搭配社群和畫面的脈絡來看，它無法說明每個人的感受。' },
        { term: '反應分數。', text: '用來排序測得的觀眾反應，幫你決定先看哪裡。分數不是觀眾比例，也不是觀看次數，更不保證這個時刻能剪成好片段。比較不同實況之前，請先比較測量區間和追蹤範圍。' },
        { term: '追蹤範圍與時間。', text: '有測量的安靜一分鐘，和缺少資料的一分鐘不一樣。請看資料涵蓋了實況的哪些部分，以及每項指標的更新時間。資料最近才載入，不代表舊的場次正在直播。反應的時間戳指的是原本實況裡的位置；有沒有可看的 VOD、時間是否對得上，要另外確認。' },
      ],
    },
    review: {
      title: '2. 把反應當作起點',
      paragraphs: [
        '從「熱門時刻」挑一個，看看它的時間，以及聊天室和表情符號的脈絡。反應分數是觀眾反應的排序，不代表影片品質，不是觀看次數，也無法預測剪輯會不會爆紅。',
        '有已驗證的 Twitch VOD 連結時，打開那個時刻，看看前後發生了什麼。光看聊天室的數字，無法知道大家為什麼有反應。值不值得分享，要看前後的畫面。',
        '如果 VOD 還在處理中或無法觀看，請保留這份不確定。圖表的測量可能是正確的，但 Twitch 上不一定有可看的錄影。不要只因為日期相近，就拿別場實況代替。',
      ],
    },
    save: {
      title: '3. 把有用的部分存起來',
      paragraphs: [
        '用擴充功能裡時刻的書籤把它存起來。在一般視窗中，本機書籤不需要帳號；如果你之前連結過帳號，書籤會存在該帳號中。無痕視窗不會在裝置上保存書籤。請持續使用同一個瀏覽器設定檔：本機儲存不是跨裝置的備份，清除瀏覽器資料或解除安裝擴充功能都可能讓它消失。',
        <>要分享時，優先使用已驗證的 VOD 連結。如果你已經知道某個可觀看的 Twitch VOD 的正確時間，<Link to="/zh-tw/guides/twitch-vod-timestamps">時間戳連結產生器</Link>可以產生乾淨的連結，你輸入的內容不會上傳到任何地方。分享連結並不會保存影片。</>,
      ],
    },
    editor: {
      title: '給剪輯者與管理員的實用流程',
      steps: [
        '挑選高峰之前，先確認是哪場實況和測量區間。',
        '不要把每個高峰都當成完成的精華，而是挑出一小批反應，放回前後脈絡中檢查。',
        '為每個有用的時刻寫一段簡短筆記：發生了什麼、需要多少前後脈絡。',
        '用觀眾會有的權限，逐一測試每個 VOD 連結。',
        '發布時間戳整理串或交給剪輯者之前，再檢查一次連結。',
      ],
      outro: 'StreamPulse 幫你發現和回看時刻。這個流程不會產生剪好的影片，不會給你內容的權利，也不能繞過限訂閱者觀看的限制。',
    },
    questions: {
      title: 'Twitch 聊天室統計：常見問題',
      items: [
        { question: '能看到 Twitch VOD 裡最常被重看的片段嗎？', answer: 'StreamPulse 測量的是聊天室和表情符號的活動，不是影片的觀看次數。反應高峰可以提示值得回看的時刻，但無法告訴你 VOD 的那一段被重看了幾次。' },
        { question: '要看實況主的聊天室統計，一定要裝擴充功能嗎？', answer: <>你可以在<HubLink>公開 Hub</HubLink>{IN_ENGLISH}瀏覽現有的測量資料。免費的桌面擴充功能會在 Twitch 聊天室旁加上 Pulse 面板，讓你邊看實況邊回看反應。</> },
        { question: '任何實況主的聊天室紀錄都完整嗎？', answer: '紀錄取決於 StreamPulse 測量了哪些實況和哪些分鐘。追蹤範圍和空缺會和資料一起顯示。頻道出現在清單上，不代表它過去的每場實況都被收集，也不代表還有可看的 VOD。' },
      ],
    },
    installGuide: '安裝教學',
    relatedLabel: '相關工具與教學',
    relatedTimestamps: '建立 Twitch 時間戳連結',
    relatedHelp: 'StreamPulse 說明',
  },
}

export function Landing() {
  return <LocalizedLanding content={content} />
}

export function TimestampsGuide() {
  return <LocalizedTimestampsGuide content={content} />
}

export function MomentsGuide() {
  return <LocalizedMomentsGuide content={content} />
}
