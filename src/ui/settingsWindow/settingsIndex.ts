import { t } from '../uiText.ts'
import { FEEDBACK_DETAIL_NEUTRAL } from '../../shared/feedbackPolicy.ts'
import type { SettingsHostTarget } from '../../shared/messages.ts'
import { AUTO_UPDATE_LABEL, DOCK_HINT, DOCK_LABEL, LIVE_SETTINGS_TITLE, VOD_JUMP_PIN_LABEL } from '../settingLabels.ts'
import { EXTENSION_ANALYTICS_INGEST_ENABLED } from '../../shared/extensionAnalytics.ts'
import { EXTENSION_DIAGNOSTICS_INGEST_ENABLED } from '../../shared/diagnosticsConsent.ts'
import { TWITCH_SIGNIN_ENABLED } from '../../shared/twitchSignIn.ts'

/**
 * The Settings window's sections and rows, in the order they show (board
 * settings-window, ★B). Search reads this table; each row renders its label
 * and hint from it, so a row and its search result never disagree. `terms`
 * are extra words search matches and nobody sees.
 */
export type SectionId = 'panel' | 'chart' | 'watch' | 'chat' | 'privacy' | 'updates'

/** `pageIntro`: the intro on the StreamPulse page, where a section has no rows that open somewhere else. */
export const SECTIONS: ReadonlyArray<{ id: SectionId; name: string; intro: string; pageIntro?: string }> = [
  { id: 'panel', name: 'Panel', intro: 'Where Pulse sits and how it looks.' },
  { id: 'chart', name: 'Chart', intro: 'How the chart draws its lanes.' },
  { id: 'watch', name: LIVE_SETTINGS_TITLE, intro: 'What Pulse does while a stream or replay plays.' },
  { id: 'chat', name: 'Chat', intro: 'What StreamPulse adds to Twitch chat.' },
  { id: 'privacy', name: 'Privacy & data', intro: 'What Pulse keeps, and where to change the rest.', pageIntro: 'What Pulse keeps, and how to remove it.' },
  { id: 'updates', name: 'Updates & help', intro: 'Your version, what’s new and where to ask.' },
]

export interface SettingsRow {
  /** null: the row is another tab of the sidebar, or a place in one; `opens` says which. */
  section: SectionId | null
  label: string
  hint?: string
  terms?: string
  /** Opens this place on the StreamPulse page instead of working in the window. */
  opens?: SettingsHostTarget
  /** Only the StreamPulse page shows this row, so only its search finds it. */
  page?: true
}

export const SWITCH_ROWS = ['dim', 'gameLine', 'grid'] as const

/** Sharing shows only while usage or crash reports can be sent; until then no row names it. */
const SHARING = EXTENSION_ANALYTICS_INGEST_ENABLED || EXTENSION_DIAGNOSTICS_INGEST_ENABLED

/** Account is a page of its own only where someone can sign in; without Twitch sign-in it would be empty. */
export const ACCOUNT_PAGE = TWITCH_SIGNIN_ENABLED

export const ROWS = {
  language: { section: 'panel', label: 'Language', terms: 'idioma español português brasil english japanese spanish portuguese traditional chinese 日本語 言語 繁體中文 語言 browser' },
  placement: { section: 'panel', label: 'Where Pulse sits', terms: 'placement inside chat floating right below sidebar' },
  dock: { section: 'panel', label: DOCK_LABEL, hint: DOCK_HINT, terms: 'dock' },
  look: { section: 'panel', label: 'Look', hint: 'Stream light glows with the colors on screen. It takes the place of a wallpaper.', terms: 'glass floating stream light ambient glow background black' },
  motion: { section: 'panel', label: 'Panel motion', hint: 'Lively adds more bounce, and emotes that float up when chat goes wild.', terms: 'animation animate move still calm lively bounce reduce' },
  accent: { section: 'panel', label: 'Accent', hint: 'The active tab and the zoom bar.', terms: 'colour color theme' },
  cards: { section: null, label: 'Cards', opens: 'supporter', hint: 'How dark the cards get over your wallpaper, so text stays readable.', terms: 'islands glass frost solid backdrop transparent island shade darkness' },
  title: { section: 'panel', label: 'Panel title', hint: 'Only you see it.', terms: 'name banner' },
  reset: { section: 'panel', label: 'Reset look and layout', terms: 'default undo' },
  colours: { section: 'chart', label: 'Colours', terms: 'chart look palette colorblind mono custom' },
  view: { section: 'chart', label: 'Graph', terms: 'single one three lines tabs' },
  style: { section: 'chart', label: 'Style', terms: 'chart lines areas bars' },
  weight: { section: 'chart', label: 'Line weight', terms: 'thin regular bold' },
  dim: { section: 'chart', label: 'Dim after the pointer', hint: 'Fades the chart right of where you point.' },
  gameLine: { section: 'chart', label: 'Live game line', hint: 'The dashed line at the end: this game is still going.' },
  grid: { section: 'chart', label: 'Guide lines', hint: 'Faint lines and lane shading behind the chart.' },
  autoUpdate: { section: 'watch', label: AUTO_UPDATE_LABEL, hint: 'Keeps the chart and viewer count current.', terms: 'live poll' },
  vodPin: { section: 'watch', label: VOD_JUMP_PIN_LABEL, hint: 'A flag where you jumped in a replay.', terms: 'vod replay' },
  away: { section: 'watch', label: 'While you were away line', hint: 'Back after 5 minutes or more, a line under the top counts the spikes you missed.', terms: 'missed tab' },
  catchUp: { section: 'watch', label: 'Catch up', hint: 'Join a stream late and play its biggest minutes so far, then go back to live.', terms: 'late missed replay highlights best minutes player' },
  reactCard: { section: 'watch', label: 'A card that reacts to chat', hint: 'When chat spikes, the picture from that second and chat’s emote fade in at the top.', terms: 'spike right now top card picture' },
  chatEffects: { section: 'chat', label: 'Chat effects', hint: 'Colours, motion and frames in Twitch chat, and how to send one.', terms: 'show me how all no motion off borders border fx type copy colors' },
  theatreChat: { section: 'chat', label: 'Chat in theatre mode', hint: 'Glass and Fully clear put chat over a full-width video.', terms: 'see through transparent clear glass overlay theater video' },
  chant: { section: 'chat', label: 'Chat’s chanting', hint: 'What chat repeats shows over the emote widget on top of the panel.', terms: 'chant line repeat spam in a row emote' },
  vote: { section: 'chat', label: 'Chat’s voting', hint: 'When chat fills with 1s and 2s, the top of the panel shows the split.', terms: 'vote poll yes no 1 2' },
  momentPictures: { section: 'privacy', label: 'Moment pictures', hint: 'Frames for Top moments, saves and History. Kept on this device.', terms: 'images thumbnails' },
  keptData: SHARING
    ? { section: 'privacy', label: 'Kept pictures, channel cache and sharing', hint: 'Remove kept pictures, the channel cache, usage and crash reports.', terms: 'share analytics diagnostics', opens: 'privacy' }
    : { section: 'privacy', label: 'Kept pictures and channel cache', hint: 'Remove kept pictures and the channel cache.', opens: 'privacy' },
  history: { section: null, label: 'My Moments history', hint: TWITCH_SIGNIN_ENABLED ? 'How long it’s kept, Clear, sync and backup.' : 'How long it’s kept, Clear and backup.', terms: 'saved storage space privacy', opens: 'moments-storage' },
  sharing: { section: 'privacy', label: 'Share usage and crash reports', terms: 'analytics diagnostics', page: true },
  version: { section: 'updates', label: 'Version', terms: 'update check now' },
  whatsNew: { section: 'updates', label: 'What’s new', terms: 'release changelog' },
  help: { section: 'updates', label: 'Help', terms: 'support questions' },
  serviceStatus: { section: 'updates', label: 'Service status', terms: 'outage down' },
  discord: { section: 'updates', label: 'Discord', hint: 'Public server', terms: 'community chat' },
  github: { section: 'updates', label: 'GitHub', hint: 'Extension source code', terms: 'repository' },
  feedback: { section: 'updates', label: 'Send feedback', hint: FEEDBACK_DETAIL_NEUTRAL, terms: 'ideas problems bug' },
  inTheWorks: { section: 'updates', label: 'Also in the works', terms: 'coming soon preview', opens: 'updates' },
  releaseNotes: { section: 'updates', label: 'All release notes', terms: 'changelog history' },
  account: { section: null, label: 'Account', terms: 'twitch login sign in sign out signin data delete', opens: 'account' },
  wallpaper: { section: null, label: 'Wallpaper', terms: 'background picture none off remove look supporter', opens: 'supporter' },
  moments: { section: null, label: 'My Moments', terms: 'saved history bookmarks', opens: 'moments' },
} satisfies Record<string, SettingsRow>

export type RowId = keyof typeof ROWS

/** Match every word. Prefer the named section or label to incidental mentions in hints. */
export function searchRows(query: string, page = false): RowId[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const section = (id: RowId) => SECTIONS.find(item => item.id === ROWS[id].section)?.name ?? ''
  const term = words.join(' ')
  const exact = (id: RowId) => Number([section(id), ROWS[id].label].some(name => name.toLowerCase() === term || t(name).toLowerCase() === term))
  return (Object.keys(ROWS) as RowId[]).filter(id => {
    const row: SettingsRow = ROWS[id]
    if (row.page && !page) return false
    if (id === 'sharing' && !SHARING) return false
    if (id === 'account' && !ACCOUNT_PAGE) return false
    const text = `${section(id)} ${t(section(id))} ${t(row.label)} ${t(row.hint ?? '')} ${row.label} ${row.hint ?? ''} ${row.terms ?? ''}`.toLowerCase()
    return words.every(word => text.includes(word))
  }).sort((a, b) => exact(b) - exact(a))
}
