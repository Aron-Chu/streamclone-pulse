/**
 * Every document a public build may hold, by its file in dist: [file, title, robots, canonical]. The build writes no
 * other HTML except the approved recaps and measured pages, which carry their own approval (content/), so anything
 * else found there is a page nobody asked for, whatever it says about itself.
 */
export const STATIC_PAGES = [
  // The builder's old address shows the guide it moved into and points search there.
  ['tools/twitch-vod-timestamp-link.html', 'Twitch VOD Timestamp Link Maker | StreamPulse', 'noindex,nofollow', 'https://streampulse.stream/guides/twitch-vod-timestamps'],
  ['guides/find-twitch-moments.html', 'How to Find the Best Moments in a Twitch VOD | StreamPulse', 'index,follow', 'https://streampulse.stream/guides/find-twitch-moments'],
  ['guides/twitch-vod-timestamps.html', 'Twitch VOD Timestamp Link Maker | StreamPulse', 'index,follow', 'https://streampulse.stream/guides/twitch-vod-timestamps'],
  ['guides.html', 'Twitch Guides: Save, Rewind and Rewatch Streams | StreamPulse', 'index,follow', 'https://streampulse.stream/guides'],
  ['guides/save-twitch-streams.html', 'How to Save Streams on Twitch (VODs) | StreamPulse', 'index,follow', 'https://streampulse.stream/guides/save-twitch-streams'],
  ['guides/watch-old-twitch-streams.html', 'How to Watch Old Twitch Streams and VODs | StreamPulse', 'index,follow', 'https://streampulse.stream/guides/watch-old-twitch-streams'],
  ['guides/rewind-twitch-stream.html', 'How to Rewind a Twitch Stream While It’s Live | StreamPulse', 'index,follow', 'https://streampulse.stream/guides/rewind-twitch-stream'],
  ['guides/twitch-chat-history.html', 'Twitch Chat History: How to See Old Chat | StreamPulse', 'index,follow', 'https://streampulse.stream/guides/twitch-chat-history'],
  ['recaps.html', 'Twitch Chat Recaps — StreamPulse', 'index,follow', 'https://streampulse.stream/recaps'],
  ['index.html', 'StreamPulse: Twitch Chat Stats & Top Moments', 'index,follow', 'https://streampulse.stream/'],
  ['analytics-fallback/index.html', 'StreamPulse Analytics', 'noindex,nofollow', 'https://streampulse.stream/analytics-fallback'],
  ['analytics-console-fallback/index.html', 'StreamPulse Analytics', 'noindex,nofollow', 'https://streampulse.stream/analytics-console-fallback'],
  ['analytics-moments-fallback/index.html', 'StreamPulse Analytics', 'noindex,nofollow', 'https://streampulse.stream/analytics-moments-fallback'],
  ['analytics.html', 'Twitch Chat Analytics: Live Stats & Top Emotes | StreamPulse', 'index,follow', 'https://streampulse.stream/analytics'],
  ['help.html', 'Help — StreamPulse', 'index,follow', 'https://streampulse.stream/help'],
  ['docs.html', 'Twitch Chat Stats API for Developers | StreamPulse', 'index,follow', 'https://streampulse.stream/docs'],
  ['docs/api.html', 'API Reference: Live Twitch Chat Counts as JSON | StreamPulse', 'index,follow', 'https://streampulse.stream/docs/api'],
  ['docs/connector.html', 'AI Connector for Twitch Chat Stats | StreamPulse', 'noindex,nofollow', 'https://streampulse.stream/docs/connector'],
  // The old help pages open a section of Help and point search there.
  ['status.html', 'Service Status — StreamPulse', 'index,follow', 'https://streampulse.stream/status'],
  ['privacy.html', 'Privacy Policy — StreamPulse', 'index,follow', 'https://streampulse.stream/privacy'],
  ['terms.html', 'Terms of Use — StreamPulse', 'index,follow', 'https://streampulse.stream/terms'],
  ['refunds.html', 'Cancellation and Refunds — StreamPulse', 'index,follow', 'https://streampulse.stream/refunds'],
  ['withdraw.html', 'Withdraw from your contract — StreamPulse', 'noindex,nofollow', 'https://streampulse.stream/withdraw'],
  ['supporter.html', 'Pulse Supporter — StreamPulse', 'index,follow', 'https://streampulse.stream/supporter'],
  ['supporter/thanks.html', 'Return to your extension — StreamPulse', 'noindex,nofollow', 'https://streampulse.stream/supporter/thanks'],
  // The document Pages serves at /account/restore (public/_redirects): the account card, which has no page heading.
  ['account-fallback/restore/index.html', 'Restore Supporter — StreamPulse', 'noindex,nofollow', 'https://streampulse.stream/account/restore'],
  ['support.html', 'Help — StreamPulse', 'noindex,nofollow', 'https://streampulse.stream/help'],
  ['feedback.html', 'Help — StreamPulse', 'noindex,nofollow', 'https://streampulse.stream/help'],
  ['discord.html', 'Discord — StreamPulse', 'noindex,nofollow', 'https://streampulse.stream/discord'],
  ['changelog.html', 'Changelog — StreamPulse', 'index,follow', 'https://streampulse.stream/changelog'],
  ['brainchat.html', 'BrainChat — StreamPulse', 'noindex,nofollow', 'https://streampulse.stream/brainchat'],
  // The home page and the two guides in each other language (src/lib/localizedPageMetadata.ts).
  ['es.html', 'StreamPulse: estadísticas del chat de Twitch y mejores momentos', 'index,follow', 'https://streampulse.stream/es'],
  ['es/guides/twitch-vod-timestamps.html', 'Enlaces de VOD de Twitch con marca de tiempo: generador y guía — StreamPulse', 'index,follow', 'https://streampulse.stream/es/guides/twitch-vod-timestamps'],
  ['es/guides/find-twitch-moments.html', 'Cómo encontrar los mejores momentos de un VOD de Twitch — StreamPulse', 'index,follow', 'https://streampulse.stream/es/guides/find-twitch-moments'],
  ['pt-br.html', 'StreamPulse: estatísticas do chat da Twitch e melhores momentos', 'index,follow', 'https://streampulse.stream/pt-br'],
  ['pt-br/guides/twitch-vod-timestamps.html', 'Link de VOD da Twitch com tempo marcado: gerador e guia — StreamPulse', 'index,follow', 'https://streampulse.stream/pt-br/guides/twitch-vod-timestamps'],
  ['pt-br/guides/find-twitch-moments.html', 'Como encontrar os melhores momentos de um VOD da Twitch — StreamPulse', 'index,follow', 'https://streampulse.stream/pt-br/guides/find-twitch-moments'],
  ['ja.html', 'StreamPulse：Twitchチャット統計と盛り上がりシーン', 'index,follow', 'https://streampulse.stream/ja'],
  ['ja/guides/twitch-vod-timestamps.html', 'Twitchアーカイブの時間指定リンク作成ツールとガイド — StreamPulse', 'index,follow', 'https://streampulse.stream/ja/guides/twitch-vod-timestamps'],
  ['ja/guides/find-twitch-moments.html', 'Twitchでチャットが盛り上がったシーンを見つけて保存する — StreamPulse', 'index,follow', 'https://streampulse.stream/ja/guides/find-twitch-moments'],
  ['zh-tw.html', 'StreamPulse：Twitch 聊天室統計與精彩時刻', 'index,follow', 'https://streampulse.stream/zh-tw'],
  ['zh-tw/guides/twitch-vod-timestamps.html', 'Twitch VOD 時間戳連結產生器與教學 — StreamPulse', 'index,follow', 'https://streampulse.stream/zh-tw/guides/twitch-vod-timestamps'],
  ['zh-tw/guides/find-twitch-moments.html', '找出並收藏 Twitch 聊天室反應熱烈的時刻 — StreamPulse', 'index,follow', 'https://streampulse.stream/zh-tw/guides/find-twitch-moments'],
  // The 404 is not a page of its own, so it names no canonical URL.
  ['404.html', 'Page not found — StreamPulse', 'noindex,nofollow', null],
]

/** Each account address and the page behind it (scripts/prerender.mjs). */
export const ACCOUNT_SHELLS = {
  'sign-in': 'AccountPage', confirm: 'AccountPage', 'link-device': 'AccountPage',
  settings: 'AccountSettings', restore: 'AccountRestore', billing: 'BillingPage', 'billing/return': 'BillingPage',
}

/** Second copies Vite preview or a rewrite serves, and the Emotes page's two files, which only its switch writes. */
const COPIES = ['analytics-fallback.html', 'analytics-console-fallback.html', 'analytics-moments-fallback.html', 'analytics/emotes.html', 'analytics-emotes/index.html',
  ...Object.keys(ACCOUNT_SHELLS).flatMap(slug => [`account-fallback/${slug}/index.html`, `account/${slug}.html`])]
export const STATIC_FILES = new Set([...STATIC_PAGES.map(([file]) => file), ...COPIES])
