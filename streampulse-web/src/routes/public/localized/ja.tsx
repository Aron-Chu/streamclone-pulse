import { Link } from 'react-router-dom'
import { HELP_PATH, PRIVACY_PATH, TERMS_PATH } from '../../../lib/externalLinks'
import { HubLink, LocalizedLanding, LocalizedMomentsGuide, LocalizedTimestampsGuide } from './LocalizedPages'
import type { LocalizedSiteContent } from './localizedContent'

/** Japanese, in the words Japanese Twitch viewers use (配信, アーカイブ, 配信者, エモート). */
const IN_ENGLISH = '（英語）'

const content: LocalizedSiteContent = {
  locale: 'ja',
  inEnglish: IN_ENGLISH,
  chrome: {
    locale: 'ja',
    homePath: '/ja',
    skipLink: 'メインコンテンツへスキップ',
    homeLabel: 'StreamPulse ホーム',
    tagline: 'Twitchチャットとエモートの統計を無料で。Twitchとは提携していません。',
    discordLabel: 'StreamPulseのDiscordに参加（新しいタブで開きます）',
    menu: 'メニュー',
    close: '閉じる',
    closeMenu: 'メニューを閉じる',
    mainNavLabel: 'メイン',
    menuPagesLabel: 'ページ',
    menuInfoLabel: 'サイト情報',
    footerNavLabel: 'フッター',
    demo: {
      beats: ['チャットが盛り上がる', 'Pulseがピークを記録', '注目のシーン', '選んで「Jump」を押す', '少し前から再生'],
      caps: ['配信で何かが起きて、コメントが一気に増えます。', '1:37:00に1分あたりのコメント数が急増し、グラフに山ができます。', '反応が特に大きかったシーンと、そのとき使われたエモートを確認できます。', 'シーンを開くと、時刻とチャットの反応がカードに表示されます。', '動画がそのシーンの数秒前に移動します。'],
      steps: 'デモの手順',
      replay: 'もう一度再生',
    },
    preferences: {
      title: 'アクセス解析の設定',
      description: '許可すると、サイトの改善のため、公開ページの種類と、インストールやHubを開くボタンのクリックを匿名でPostHogに送信します。対象の公開概要はチャンネル概要か配信の振り返り、対象のツールやガイドはその種類だけを記録します。チャンネル名や配信IDは送りません。時間指定リンクの作成に成功すると、リンクや時刻を含めずに作成回数を記録します。リンクをコピーした後、任意で質問が1つのフォームを開けます。PostHogはフォームを開いた回数、閉じた回数、送信した回数を集計します。送信時のみ「はい」か「まだ」の回答とツールの種類、重複防止用の一時的な送信IDを送ります。アカウントページ、その他の分析ページ、Twitchの視聴は対象外です。Cookie、セッション録画、個人プロフィールは使用しません。',
      blocked: 'ブラウザが追跡を拒否しているため、アクセス解析はオフです。',
      unavailable: '任意のアクセス解析は現在利用できないため、オフです。',
      on: '匿名のアクセス解析はオンです。いつでもオフにできます。',
      off: '匿名のアクセス解析はオフです。',
      allow: '匿名のアクセス解析を許可',
      disable: 'アクセス解析をオフにする',
      decline: 'オフのままにする',
      note: '設定はこのブラウザに保存されます。オフにすると今後の送信は止まりますが、送信済みのデータは取り消せません。',
      policy: 'プライバシーポリシーを読む（英語）',
    },
    navLabels: {
      '/analytics': 'Hub',
      '/analytics/emotes': 'エモート',
      '/analytics/moments': 'モーメント',
      [HELP_PATH]: 'ヘルプ',
      '/recaps': '配信まとめ',
      '/status': 'ステータス',
      '/changelog': '更新履歴',
      [PRIVACY_PATH]: 'プライバシー',
      [TERMS_PATH]: '利用規約',
    },
    installLong: store => `StreamPulseを${store}に追加`,
    installShort: store => `${store}に追加`,
  },
  landing: {
    headlineLead: 'Twitchで、\u200Bチャットが\u200B',
    headlineAccent: '本当に\u200B沸いた\u200B瞬間を\u200B見つけよう。',
    lead: '追跡しているTwitchチャンネルのチャット、エモート、盛り上がりシーンを1分ごとに。',
    tickerLabel: '最新のエモートとチャンネルのスナップショット',
    trendingEmotes: '話題のエモート',
    trendingChannels: '話題のチャンネル',
    tickerPause: ticker => `${ticker}を一時停止`,
    tickerPlay: ticker => `${ticker}を再生`,
    tryLabel: '試す',
    liveChannelLabel: (name, viewers) => `${name}、配信中、視聴者${viewers}人`,
    openHub: 'Hubを開く',
    desktopNote: (chrome, edge, firefox) => <>{chrome}・{edge}・{firefox}用のデスクトップ拡張機能</>,
    scrollCue: 'Twitchチャットの横で動く様子を見る',
    demoTitle: 'Twitchチャットの横で見てみよう',
    demoSample: 'サンプルデータ・操作できるデモ',
    demoText: '架空の配信で表示した拡張機能のパネルです。数字はインターフェースの説明用で、実際の配信ではありません。パネルは今のところ英語のみです。',
    demoFallback: 'Twitchチャットの横で動く拡張機能の短いデモです。チャットが一気に流れると、Pulseがその山に印を付け、動画をその少し前に戻します。このセクションが表示され、JavaScriptが有効なときに再生されます。',
    aboutTitle: 'StreamPulseとは？',
    aboutText: 'StreamPulseは、Chrome・Edge・Firefox用の無料デスクトップ拡張機能で、このサイトがそのHubです。追跡しているチャンネルについて、Twitchチャットのメッセージと、7TVを含むよく使われたエモートを1分ごとに数え、チャットが急に盛り上がった瞬間に印を付けます。',
    guidesTitle: '日本語のガイド',
    englishNote: 'このページと2つのガイドは日本語です。Hub、拡張機能のパネル、ヘルプは今のところ英語のみです。',
    timestampsGuide: 'Twitchアーカイブを指定した時間から再生するリンクを作る',
    momentsGuide: 'チャットが盛り上がったシーンを見つけて保存する',
  },
  timestamps: {
    title: 'Twitchアーカイブの時間指定リンク',
    intro: <>Twitchのアーカイブ（VOD）の特定の時間にリンクするには、URLに<code>?t=</code>と時間を付けます。たとえば<code>twitch.tv/videos/<var>動画ID</var>?t=1h23m45s</code>は、1時間23分45秒から再生されます。URLにすでにクエリ文字列がある場合は<code>&amp;t=</code>を使います。すでに<code>t</code>パラメーターがある場合は、その値を置き換えます。URLに<code>#</code>とその後に続く文字がある場合は、時間を<code>#</code>の前に入れます。</>,
    builderIntro: '下にアーカイブのリンクと時間を貼り付けると、コピーできるリンクを作成します。リンクと時間はブラウザーの中だけで処理されます。共有する前に、アーカイブがまだ残っているか確認してください。',
    builder: {
      sectionLabel: '時間指定リンク作成ツール',
      videoLabel: 'TwitchアーカイブのリンクまたはビデオID',
      videoHelp: 'チャンネルやクリップのURLではなく、アーカイブの /videos/ リンクを使ってください。',
      timeLabel: '開始時間',
      timeHelp: 'h:mm:ss、m:ss、秒数（整数）、または 1h23m45s の形式で入力します。空欄にすると、リンクにすでに付いている時間を使います。最初から再生するには 0 を入力します。',
      videoError: 'Twitchの過去の配信のリンク（twitch.tv/videos/ の後に動画IDが続くもの）か、数字の動画IDを入力してください。ライブ中のチャンネルやクリップのリンクとは異なります。',
      timeError: '開始時間を秒単位で入力してください（1:23:45、23:45、5025、1h23m45s など）。コロン区切りの場合、秒と真ん中の分は60未満にしてください。',
      submit: 'リンクを作成',
      resultLabel: '時間指定リンク',
      resultTitle: time => `${time} から再生されるリンク`,
      outputLabel: '時間指定付きのTwitchリンク',
      copy: 'リンクをコピー',
      open: 'Twitchで開く',
      copied: 'リンクをコピーしました。',
      copyFailed: 'ここではコピーできません。リンクを選択したので、ブラウザーかキーボードでコピーしてください。',
      resultNote: '形式が正しいリンクでも、削除済み、非公開、サブスク限定、または指定した時間より短い動画を指していることがあります。共有する前にTwitchで開いて確認してください。',
    },
    shareTip: 'Twitchでアーカイブを見ている最中なら、「共有」ボタンから、選んだ秒数から再生されるリンクを共有することもできます。',
    whichTimeTitle: '入力する時間',
    whichTime: [
      'Twitchプレーヤーに表示される経過時間を使います。1:23:45は、そのアーカイブの開始から1時間23分45秒の位置です。「午後8時15分」のような時刻では、アーカイブ内の位置は指定できません。',
      'StreamPulseでシーンを見つけたなら、そのシーンに再生ボタンがあればそれを使ってください。配信中の時間とアーカイブの時間はずれることがあり、このツールはそのずれを補正しません。',
    ],
    whyTitle: 'アーカイブのリンクが使えなくなる理由',
    whyIntro: 'Twitchがアーカイブを保存するのは、配信者が過去の配信の保存をオンにしている場合だけです。保存期間は次のとおりです。',
    retention: [
      'ほとんどの配信者：7日間',
      'アフィリエイト：14日間',
      'パートナー、Prime・Turboユーザー：60日間',
    ],
    whyOutro: '配信者がアーカイブを削除したり、視聴できる人を制限したりすることもあります。最新のルールは',
    twitchVodGuide: 'Twitchのオンデマンドコンテンツのガイドで確認できます。',
    checkTitle: '共有する前にリンクを確認する',
    checkSteps: [
      '正しい配信者のアーカイブを開く。',
      '共有する相手が視聴できるか確認する。',
      '時間がアーカイブの長さの範囲内か確認する。',
      '完成したリンクを開き、数秒見てシーンを確かめる。',
    ],
    backupNote: '保存したリンクは動画のバックアップではありません。StreamPulseが表示するのは追跡している配信のチャットの反応で、削除されたアーカイブの復元や、すべての過去のアーカイブの分析はしません。',
    exploreHub: '追跡中のチャンネルを見る',
    relatedLabel: '関連ガイドとヘルプ',
    relatedMoments: '盛り上がりシーンを見つけて保存する',
    relatedHelp: 'StreamPulseのヘルプ',
    sourceNote: 'Twitchの情報は2026年11月30日に確認しました。',
    twitchShareGuide: 'Twitchの配信を共有する方法（ガイド）',
  },
  moments: {
    title: 'Twitchでチャットが盛り上がったシーンを見つけて保存する',
    intro: 'チャットの反応は、配信に追いつきたいときや長い配信を振り返るときの良い手がかりになります。計測された山から始めて、前後の流れを見て、また見返したいシーンを保存しましょう。',
    tocLabel: 'このページの内容',
    toc: {
      coverage: '計測範囲を確認',
      data: '数字の意味',
      review: 'シーンを確認',
      save: '保存する',
      editor: '編集者向けの手順',
      questions: 'よくある質問',
    },
    coverage: {
      title: '1. 追跡している配信から始める',
      paragraphs: [
        <>StreamPulseをインストールし、Twitchのチャンネルかアーカイブを開きます。チャットの横にある Chat / Pulse の切り替えでパネルを開きます。<HubLink>公開Hub</HubLink>{IN_ENGLISH}から始めることもできます。</>,
        'データと一緒に表示される計測範囲と更新時刻を確認してください。計測されていて静かだった1分、収集が途切れた区間、チャットの計測がない配信は、それぞれ意味が違います。視聴者数だけでは、チャットが反応したことはわかりません。',
        '配信まとめがあるのは、StreamPulseが追跡した配信だけです。拡張機能を入れても、任意の古いアーカイブの抜けている履歴は再現されません。計測された履歴がない場合は、Twitchのアーカイブを見て、時間を手でメモしてください。',
      ],
    },
    data: {
      title: 'StreamPulseのチャット統計が計測するもの',
      items: [
        { term: 'チャットのメッセージ数。', text: '計測した区間の活発さを表す数で、発言した人の数ではありません。視聴者数は別の指標で、視聴者が多くてもチャットが活発だったとは限りません。' },
        { term: 'エモートの使用数。', text: '1つのメッセージに複数のエモートが入ることがあるため、エモートの使用数がメッセージ数を上回ることがあります。エモートが一気に増えたときは、コミュニティとシーンの文脈が必要です。全員がどう感じたかまではわかりません。' },
        { term: 'リアクションスコア。', text: '計測した視聴者の反応を並べて、確認する順番を決めるためのものです。視聴者の割合でも再生回数でもなく、そのシーンが良いクリップになる保証でもありません。配信どうしを比べる前に、計測区間と計測範囲を比べてください。' },
        { term: '計測範囲とタイミング。', text: '計測されていて静かだった1分と、データのない1分は違います。データが配信のどの部分をカバーしているか、指標ごとにいつ更新されたかを確認してください。最近データを読み込んだからといって、古いセッションが配信中とは限りません。反応のタイムスタンプは元の配信の中の位置を示すもので、見られるアーカイブがあるか、時間が合っているかは別に確認が必要です。' },
      ],
    },
    review: {
      title: '2. 反応をきっかけにする',
      paragraphs: [
        'Top Moments から1つ選び、その時間とチャット・エモートの流れを確認します。リアクションスコアは視聴者の反応の順位で、動画の質や再生回数を表すものでも、クリップがバズることを予測するものでもありません。',
        '確認済みのTwitchアーカイブへのリンクがある場合は、シーンを開いて前後も見てください。チャットが反応したのは、冗談かもしれないし、驚きのプレイやレイド、あるいは動画と関係のないことかもしれません。共有する価値があるかは、前後のシーンで決まります。',
        'アーカイブが処理中だったり見られなかったりする場合は、その不確かさを残しておきましょう。グラフの計測が正しくても、Twitchに見られる録画がないことがあります。日付が近いからといって、別の配信で代用しないでください。',
      ],
    },
    save: {
      title: '3. 役立つ部分を保存する',
      paragraphs: [
        '拡張機能のシーンにあるブックマークで保存できます。通常のウィンドウなら、ローカルのブックマークにアカウントは要りません。以前にアカウントを連携している場合は、そのアカウントに保存されます。プライベートウィンドウでは端末にブックマークは残りません。同じブラウザーのプロフィールを使い続けてください。ローカル保存は端末間のバックアップではなく、ブラウザーのデータを消したり拡張機能をアンインストールしたりすると消えることがあります。',
        <>共有するときは、確認済みのアーカイブリンクを使いましょう。見られるTwitchアーカイブの正しい時間がわかっている場合は、<Link to="/ja/guides/twitch-vod-timestamps">時間指定リンク作成ツール</Link>で、入力内容をどこにも送らずにきれいなリンクを作れます。リンクを共有しても、動画そのものは保存されません。</>,
      ],
    },
    editor: {
      title: '編集者・モデレーター向けの実践手順',
      steps: [
        '山を選ぶ前に、配信と計測区間を確認する。',
        'すべての山を完成したハイライトとして扱わず、反応の候補を少しだけ選んで前後の流れで確認する。',
        '役立つシーンごとに、何が起きたか、前後の文脈がどのくらい必要かを短くメモする。',
        '視聴者と同じ権限で、アーカイブのリンクを1つずつ試す。',
        'タイムスタンプのまとめを投稿したり編集者に渡したりする前に、もう一度リンクを確認する。',
      ],
      outro: 'StreamPulseはシーンを見つけて確認するための道具です。この手順で編集済みの動画ができるわけではなく、動画の権利が得られるわけでも、サブスク限定の視聴制限を回避できるわけでもありません。',
    },
    questions: {
      title: 'Twitchチャット統計：よくある質問',
      items: [
        { question: 'Twitchアーカイブの中で、よく見返された部分はわかりますか？', answer: 'StreamPulseが計測しているのはチャットとエモートの活動で、動画の再生回数ではありません。反応の山は確認すべきシーンの目安になりますが、アーカイブのその部分が何回見返されたかはわかりません。' },
        { question: '配信者のチャット統計を見るのに拡張機能は必要ですか？', answer: <><HubLink>公開Hub</HubLink>{IN_ENGLISH}で、計測済みのデータを見ることができます。無料のデスクトップ拡張機能を入れると、Twitchチャットの横にPulseパネルが表示され、視聴しながら反応を確認できます。</> },
        { question: 'どの配信者でもチャットの全履歴が見られますか？', answer: '履歴があるのは、StreamPulseが計測した配信と時間帯だけです。計測範囲と抜けている部分はデータと一緒に表示されます。チャンネルが一覧にあっても、過去のすべての配信が収集されているとは限らず、見られるアーカイブが残っているとも限りません。' },
      ],
    },
    installGuide: 'インストールガイド',
    relatedLabel: '関連ツールとガイド',
    relatedTimestamps: 'Twitchの時間指定リンクを作る',
    relatedHelp: 'StreamPulseのヘルプ',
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
