import { t } from '../uiText.ts'
import { LANGUAGE_KEY, LANGUAGE_NAMES, languagePreference, type LanguagePreference } from '../../shared/uiLanguage.ts'
import { FeedbackButton } from '../FeedbackButton.tsx'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { sendBackgroundMessage } from '../../content/bridge.ts'
import { backgroundErrorMessage } from '../../shared/backgroundResponse.ts'
import type { SettingsHostTarget } from '../../shared/messages.ts'
import { COMMUNITY_LINKS, GITHUB_REPO_URL, HELP_LINKS } from '../../shared/portalLinks.ts'
import { CHANGELOG_URL } from '../../shared/siteUrls.ts'
import { CURRENT_RELEASE, installedExtensionVersion } from '../../shared/releaseManifest.ts'
import { getPanelLook, type PanelLook } from '../../shared/panelLook.ts'
import { getPanelMotion, setPanelMotion, type PanelMotion } from '../../shared/panelMotion.ts'
import { DEFAULT_CHART_LOOK, getMomentPicturesEnabled, getPanelLayout, getPulseWallpaper, getVodJumpChartPinEnabled, setMomentPicturesEnabled, setPanelLayout, setPanelLook, setVodJumpChartPinEnabled, type ChartColours, type ChartLook, type ChartStyle, type ChartWeight, type PanelLayout } from '../../shared/storage.ts'
import { getChatEffectsMode, setChatEffectsMode, type ChatEffectsMode } from '../../shared/chatEffects.ts'
import { getAwayLineEnabled, setAwayLineEnabled } from '../../shared/awayLine.ts'
import { getChantLineEnabled, getChatVoteEnabled, setChantLineEnabled, setChatVoteEnabled } from '../../shared/chantLine.ts'
import { getFollowsFlag, TWITCH_FOLLOWS_STATE_KEY, type FollowsFlag } from '../../shared/twitchFollows.ts'
import { releaseHighlights } from '../ChangelogCard.tsx'
import { CHART_PALETTES, saveChartLook, useChartLook } from '../chartLook.ts'
import type { ChatPageView } from '../ChatPage.tsx'
import { getCatchUp, getReactCard, getTheatreChat, setCatchUp, setReactCard, setTheatreChat, type CatchUpPlace, type TheatreChat } from '../../shared/liveExtras.ts'
import { pinnedChatBadgeKeys } from '../../shared/chatBadgeKeys.ts'
import { ChoicePicker, type ChoiceOption } from '../ChoicePicker.tsx'
import { ACCENT_THEME_OPTIONS } from '../overlayTheme.ts'
import { PickedTick, PLACEMENT_CHOICES } from '../placementChoices.tsx'
import { PanelTitleRow, usePanelTitle } from '../PulseBanner.tsx'
import { PulseThemedSelect } from '../PulseThemedSelect.tsx'
import { SAVE_FAILED } from '../SaveStatus.tsx'
import { DOCK_NEEDS_SIDEBAR, PLACEMENT_LABEL } from '../settingLabels.ts'
import type { usePulsePreferences } from '../usePulsePreferences.ts'
import { ROWS, SWITCH_ROWS, type RowId, type SectionId } from './settingsIndex.ts'

type Preferences = ReturnType<typeof usePulsePreferences>
export type OpenOnPage = (target: SettingsHostTarget) => void

/**
 * The rows only the StreamPulse page can run, built by the page and shown in
 * place of the ↗ rows (board settings-window, Phase 2). They read data a
 * Twitch tab can't reach (kept pictures, the session cache, My Moments,
 * sharing choices), so they never ship in this chunk.
 */
export interface PageParts {
  /** At the top of Panel: channels an earlier version saved but never synced, to confirm or remove. */
  legacyWatchlist?: ReactNode
  /** Under Moment pictures: Remove kept pictures. */
  keptPictures?: ReactNode
  /** Cache recently viewed channel data, its count and Clear. */
  cache?: ReactNode
  /** Share usage and Share crash reports. */
  sharing?: ReactNode
  inTheWorks?: ReactNode
  releasePreview?: ReactNode
  /** Settings > Chat itself; over Twitch the window loads it (ChatPageSlot.tsx). */
  ChatPage?: ChatPageView
  /** The end of Chat: Supporter crests and paints. */
  chat?: ReactNode
}

// The board's icons (24 x 24, stroked by the stylesheet).
export const OUT = 'M7 17 17 7M9 7h8v8'
export const REDO = 'M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5'
export const DONE = 'm5 12.5 4.5 4.5L19 7.5'
export const CLOSE = 'M6 6l12 12M18 6 6 18'
export const FIND = 'm20 20-4.5-4.5M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0'
export const ON = 'm9 6 6 6-6 6'
export const Icon = ({ d }: { d: string }) => <svg className="pulse-sw-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={d} /></svg>

/** What Panel's Reset replaced, for the 20-second Undo beside it. */
export type PanelUndo = Pick<Preferences, 'accent' | 'placement' | 'dock' | 'density'> & { title: string; layout: PanelLayout | null; look: ChartLook; panelLook: PanelLook }
export type PanelUndoState = [PanelUndo | null, (next: PanelUndo | null) => void]

/**
 * The Undo and its 20-second clock. The window holds it, so going to another
 * section and back keeps the Undo until its time runs out.
 */
export function usePanelUndo(): PanelUndoState {
  const [undo, setUndo] = useState<PanelUndo | null>(null)
  useEffect(() => {
    if (!undo) return
    const timer = window.setTimeout(() => setUndo(null), 20_000)
    return () => window.clearTimeout(timer)
  }, [undo])
  return [undo, setUndo]
}

/** The open section's rows. Each row carries data-sw-row, which search lands on. */
export function SectionBody({ section, preferences, openOnPage, onWallpaper, opening, parts, ChatPage, member, momentsTab, panelUndo }: {
  section: SectionId
  preferences: Preferences
  openOnPage: OpenOnPage
  /** Background > Wallpaper: opens the pictures, which are chosen on the Supporter page. */
  onWallpaper: () => void
  opening: boolean
  /** On the StreamPulse page: its own rows, in place of the ↗ rows. */
  parts?: PageParts
  /** Over Twitch: Settings > Chat once its script is in. */
  ChatPage?: ChatPageView | null
  /** Over Twitch, a Supporter: Chat links to their badge, in a build that can show one. */
  member?: boolean
  /** Over Twitch, when My Moments is a tab of the window: its history is there, so Privacy & data has no row for it. */
  momentsTab?: boolean
  /** Panel's Undo, held by the window so a section switch keeps it. */
  panelUndo?: PanelUndoState
}) {
  switch (section) {
    case 'panel': return <>{parts?.legacyWatchlist}<PanelSection preferences={preferences} onWallpaper={onWallpaper} panelUndo={panelUndo} /></>
    case 'chart': return <ChartSection />
    case 'watch': return (<>
      <div className="pulse-sw-card">
        <ToggleRow id="autoUpdate" checked={preferences.autoUpdate} onChange={preferences.setAutoUpdate} />
        <StoredToggleRow id="vodPin" read={getVodJumpChartPinEnabled} write={setVodJumpChartPinEnabled} />
        <StoredToggleRow id="away" read={getAwayLineEnabled} write={setAwayLineEnabled} />
      </div>
      <div className="pulse-sw-card">
        <CatchUpRow />
        <StoredToggleRow id="reactCard" read={getReactCard} write={setReactCard} />
      </div>
    </>)
    case 'chat': return (
      <ChatSection ChatPage={parts?.ChatPage ?? ChatPage}>
        <TheatreChatField />
        <div className="pulse-sw-card">
          <p className="pulse-sw-ct">{t('On the panel')}</p>
          <StoredToggleRow id="chant" read={getChantLineEnabled} write={setChantLineEnabled} />
          <StoredToggleRow id="vote" read={getChatVoteEnabled} write={setChatVoteEnabled} />
        </div>
        {member && pinnedChatBadgeKeys().length ? (
          <div className="pulse-sw-card">
            <button type="button" className="pulse-sw-row" data-settings-host-cta="supporter" disabled={opening} onClick={() => openOnPage('supporter')}>
              <span>{t('Your badge')}<span className="pulse-sw-hint">{t('Show your crest to other StreamPulse viewers in chat.')}</span></span>
              <Icon d={OUT} />
            </button>
          </div>
        ) : null}
        {parts?.chat}
      </ChatSection>
    )
    case 'privacy': return parts ? <>
      <div className="pulse-sw-card">
        <StoredToggleRow id="momentPictures" read={getMomentPicturesEnabled} write={setMomentPicturesEnabled} />
        <div data-sw-row="keptData">{parts.keptPictures}{parts.cache}</div>
        <FollowsRow />
      </div>
      {parts.sharing ? <div data-sw-row="sharing">{parts.sharing}</div> : null}
    </> : <>
      <div className="pulse-sw-card">
        <StoredToggleRow id="momentPictures" read={getMomentPicturesEnabled} write={setMomentPicturesEnabled} />
        <FollowsRow />
      </div>
      <div className="pulse-sw-card">
        <p className="pulse-sw-ct">{t('On the StreamPulse page')}</p>
        <PageRow id="keptData" openOnPage={openOnPage} opening={opening} />
        {momentsTab ? null : <PageRow id="history" openOnPage={openOnPage} opening={opening} />}
      </div>
    </>
    case 'updates': return <UpdatesSection openOnPage={openOnPage} opening={opening} parts={parts} />
  }
}

const readLanguage = async () => languagePreference((await chrome.storage.sync.get(LANGUAGE_KEY))[LANGUAGE_KEY])
const writeLanguage = (language: LanguagePreference) => chrome.storage.sync.set({ [LANGUAGE_KEY]: language })

function LanguageField() {
  const [value, save, note] = useStoredSetting(readLanguage, writeLanguage)
  const label = t(ROWS.language.label)
  return <div className="pulse-sw-card" data-sw-row="language">
    <div className="pulse-sw-row pulse-sw-language">
      <span>{label}{label !== 'Language' ? <small lang="en"> / Language</small> : null}</span>
      <PulseThemedSelect
        ariaLabel={label === 'Language' ? label : `${label} / Language`}
        value={value ?? 'auto'}
        disabled={!value}
        options={[{ value: 'auto', label: t('Browser default') }, ...Object.entries(LANGUAGE_NAMES).map(([code, name]) => ({ value: code, label: name, lang: code }))]}
        onChange={code => save(languagePreference(code))}
      />
    </div>
    {note}
  </div>
}

type Background = PanelLook | 'wallpaper'
/**
 * What is behind the panel now: one of three, and the last pick wins
 * (storage.ts). A wallpaper only draws for a Supporter (PulseWallpaper.tsx),
 * so one left from before counts as nothing.
 */
async function getBackground(): Promise<Background> {
  if ((await getPulseWallpaper()).key) {
    const seen = await sendBackgroundMessage({ type: 'SUPPORTER_APPEARANCE', held: true }).catch(() => null)
    if (seen && 'perks' in seen && seen.perks) return 'wallpaper'
  }
  return getPanelLook()
}
/** Wallpaper is never saved here: picking it opens the pictures. */
const setBackground = async (next: Background) => { if (next !== 'wallpaper') await setPanelLook(next) }

/** A small drawing of the panel on each background: its graph, two cards and the glass bar, on black, over the stream's colours or over a picture. */
const lookDrawing = (look: Background) => <><span className="pulse-look-mini" data-look={look} aria-hidden="true">
  <svg viewBox="0 0 120 34" preserveAspectRatio="none"><path d="M0 28 14 22 26 25 38 12 48 20 60 17 72 5 84 19 96 15 108 23 120 18" /></svg><i /><i /><b />
</span><PickedTick /></>
const BACKGROUND_OPTIONS: ReadonlyArray<ChoiceOption<Background>> = [
  { value: 'floating', label: 'Plain', icon: lookDrawing('floating') },
  { value: 'light', label: 'Stream light', icon: lookDrawing('light') },
  { value: 'wallpaper', label: 'Wallpaper', icon: lookDrawing('wallpaper'), opens: true },
]

const MOTION_OPTIONS: ReadonlyArray<ChoiceOption<PanelMotion>> = [{ value: 'calm', label: 'Calm' }, { value: 'lively', label: 'Lively' }, { value: 'still', label: 'Still' }]
/** Motion covers chat effects too, so a pick here replaces the No motion they once had of their own. */
async function saveMotion(next: PanelMotion): Promise<void> {
  await setPanelMotion(next)
  if (await getChatEffectsMode() === 'colours') await setChatEffectsMode('all')
}
function MotionRow() {
  const [motion, save, note] = useStoredSetting(getPanelMotion, saveMotion)
  return (
    <div className="pulse-sw-card">
      <div className="pulse-sw-set pulse-sw-three" data-sw-row="motion">
        <span>{t(ROWS.motion.label)}<span className="pulse-sw-hint">{t(ROWS.motion.hint)}</span>{note}</span>
        <ChoicePicker kind="density" groupLabel={ROWS.motion.label} options={MOTION_OPTIONS} value={motion} onChange={next => next === motion ? void saveMotion(next).catch(() => undefined) : save(next)} />
      </div>
    </div>
  )
}

function PanelSection({ preferences, onWallpaper, panelUndo }: { preferences: Preferences; onWallpaper: () => void; panelUndo?: PanelUndoState }) {
  const isSidebar = preferences.placement === 'sidebar'
  const panelTitle = usePanelTitle()
  const look = useChartLook()
  const [background, saveBackground, backgroundNote] = useStoredSetting(getBackground, setBackground)
  const [resetting, setResetting] = useState(false)
  const [failed, setFailed] = useState(false)
  // What Reset replaced, for the 20-second Undo beside it: the window's when it passes one.
  const ownUndo = usePanelUndo()
  const [undo, setUndo] = panelUndo ?? ownUndo

  function reset(): void {
    setResetting(true)
    setFailed(false)
    setUndo(null)
    const { accent, placement, dock, density } = preferences
    const title = panelTitle.banner.value.title
    const before = look
    const lookBefore = background === 'light' ? 'light' : 'floating'
    void getPanelLayout().catch(() => null).then(layout =>
      Promise.all([preferences.resetAppearanceAndLayout(), panelTitle.reset(), setPanelLook(null)]).then(([done, titleDone]) => {
        if (!done || !titleDone) return setFailed(true)
        return saveChartLook(DEFAULT_CHART_LOOK).then(ok => {
          setFailed(!ok)
          setUndo({ accent, placement, dock, density, title, layout, look: before, panelLook: lookBefore })
        })
      }))
      .finally(() => setResetting(false))
  }
  /** Puts back the look, the layout, the title and the chart look Reset replaced. */
  function putBack(): void {
    const before = undo
    if (!before) return
    setUndo(null)
    setResetting(true)
    void Promise.all([
      saveChartLook(before.look),
      before.panelLook === 'light' ? setPanelLook('light').then(() => true, () => false) : Promise.resolve(true),
      preferences.setAccent(before.accent), preferences.setPlacement(before.placement), preferences.setDock(before.dock), preferences.setDensity(before.density),
      before.layout ? setPanelLayout(before.layout).then(() => true, () => false) : Promise.resolve(true),
      panelTitle.commit(before.title).then(ok => { panelTitle.setTitle(before.title); return ok }),
    ]).then(results => setFailed(!results.every(Boolean))).finally(() => setResetting(false))
  }

  return <>
    <LanguageField />
    <div className="pulse-sw-card">
      <p className="pulse-sw-ct">{t(ROWS.placement.label)}</p>
      <div className="pulse-sw-field" data-sw-row="placement">
        <ChoicePicker kind="placement" groupLabel={PLACEMENT_LABEL} options={PLACEMENT_CHOICES} value={preferences.placement} onChange={next => void preferences.setPlacement(next)} />
      </div>
      {/* Indented under the placements: it only works with Inside chat. */}
      <ToggleRow id="dock" hint={isSidebar ? undefined : DOCK_NEEDS_SIDEBAR} checked={preferences.dock} disabled={!isSidebar} onChange={preferences.setDock} />
    </div>
    <div className="pulse-sw-card">
      <p className="pulse-sw-ct">{t(ROWS.look.label)}</p>
      <div className="pulse-sw-field" data-sw-row="look">
        {/* Picking the one already shown stores it, so a computer set to less transparency still gets the glass asked for. */}
        <ChoicePicker kind="tile" groupLabel={ROWS.look.label} options={BACKGROUND_OPTIONS} value={background}
          onChange={next => next === 'wallpaper' ? onWallpaper() : next === background ? void setPanelLook(next).catch(() => undefined) : saveBackground(next)} />
        <p className="pulse-sw-hint">{t(ROWS.look.hint)}</p>
        {backgroundNote}
      </div>
    </div>
    <MotionRow />
    <div className="pulse-sw-card">
      <p className="pulse-sw-ct">{t(ROWS.accent.label)}</p>
      <div className="pulse-sw-field" data-sw-row="accent">
        <ChoicePicker kind="accent" groupLabel={ROWS.accent.label} options={ACCENT_THEME_OPTIONS} value={preferences.accent} onChange={next => void preferences.setAccent(next)} />
        <p className="pulse-sw-hint">{t(ROWS.accent.hint)}</p>
      </div>
    </div>
    <div className="pulse-sw-card">
      <div data-sw-row="title"><PanelTitleRow panelTitle={panelTitle} /></div>
    </div>
    <div className="pulse-sw-foot" data-sw-row="reset">
      <button type="button" className="pulse-quiet-btn" aria-busy={resetting || undefined} onClick={() => { if (!resetting) reset() }}>{t(ROWS.reset.label)}</button>
      {undo ? <span className="pulse-settings-undo-pill" role="status">{t('Look and layout reset')}<button type="button" className="pulse-settings-undo" disabled={resetting} onClick={putBack}>{t('Undo')}</button></span> : null}
      {failed ? <span className="pulse-save-failure" role="alert">{t(SAVE_FAILED)}</span> : null}
    </div>
  </>
}

/**
 * Twitch follows (★T1): shown only while Twitch is connected, or after Twitch ended it. Disconnect asks the
 * worker to cancel the token at Twitch and delete it here. The row reads only the flag beside the token.
 */
function FollowsRow() {
  const [flag, setFlag] = useState<FollowsFlag>()
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    const load = () => { getFollowsFlag().then(next => { if (live) setFlag(next) }, () => undefined) }
    load()
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === 'local' && changes[TWITCH_FOLLOWS_STATE_KEY]) load() }
    const events = typeof chrome === 'undefined' ? undefined : chrome.storage?.onChanged
    events?.addListener(changed)
    return () => {
      live = false
      events?.removeListener(changed)
    }
  }, [])
  if (!flag) return null
  const disconnect = (): void => {
    setBusy(true)
    // A stand-in chrome without runtime can throw before the promise: started inside one.
    void Promise.resolve().then(() => sendBackgroundMessage({ type: 'TWITCH_FOLLOWS', action: 'disconnect' })).catch(() => undefined).finally(() => setBusy(false))
  }
  return (
    <div className="pulse-sw-row" data-sw-row="follows">
      <span>Twitch follows<span className="pulse-sw-hint">{flag === 'on' ? 'Your streamers shows your live follows. The token stays in this browser.' : 'Twitch ended the connection. Reconnect from Your streamers.'}</span></span>
      <button type="button" className="pulse-secondary-btn" aria-busy={busy || undefined} disabled={busy} onClick={disconnect}>Disconnect</button>
    </div>
  )
}

/**
 * A stored setting read on mount, read again when storage changes elsewhere,
 * and saved on each change; a failed save puts the old value back. The note is
 * a load error (a status) or a save failure (an alert). Looks' Islands row uses it too.
 */
function useStoredSetting<T>(read: () => Promise<T>, write: (value: T) => Promise<void>): [T | undefined, (next: T) => void, ReactNode] {
  const [value, setValue] = useState<T>()
  const [problem, setProblem] = useState<'load' | 'save'>()
  // Only the newest read or pick is shown: a slow older read must not bring back what it replaced.
  const turn = useRef(0)
  useEffect(() => {
    let live = true
    const load = () => {
      const mine = ++turn.current
      const current = () => live && mine === turn.current
      read().then(next => { if (current()) setValue(next) }, () => { if (current()) setProblem('load') })
    }
    load()
    // The StreamPulse page or another tab may change it while the window is open.
    const changed = (_changes: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === 'sync' || area === 'local') load() }
    const events = typeof chrome === 'undefined' ? undefined : chrome.storage?.onChanged
    events?.addListener(changed)
    return () => {
      live = false
      events?.removeListener(changed)
    }
  }, [read])
  const save = (next: T) => {
    if (next === value) return
    const before = value
    turn.current++
    setValue(next)
    setProblem(undefined)
    // Shows what is stored, which a quicker second change may already have replaced.
    write(next).catch(() => {
      setProblem('save')
      read().then(setValue, () => setValue(before))
    })
  }
  const note = problem === 'save' ? <span className="pulse-sw-hint pulse-save-failure" role="alert">{t(SAVE_FAILED)}</span>
    : problem === 'load' && value === undefined ? <span className="pulse-sw-hint pulse-save-failure" role="status">{t('Could not load this setting')}</span>
    : null
  return [value, save, note]
}

/** A stored on/off setting. */
function StoredToggleRow({ id, read, write }: { id: RowId; read: () => Promise<boolean>; write: (on: boolean) => Promise<void> }) {
  const [on, save, note] = useStoredSetting(read, write)
  return <ToggleRow id={id} checked={on === true} disabled={on === undefined} note={note} onChange={save} />
}

const CHAT_EFFECTS_SEEN: Record<ChatEffectsMode, string> = {
  all: 'You see colours, motion and frames.',
  colours: 'You see colours and frames. Nothing moves.',
  off: 'You see messages as they were typed.',
}

/**
 * Chat (Aron's picks, 26 and 31 Dec): chat effects on or off, inside the page
 * that shows them all. Whether they move is Panel > Motion. The row is here,
 * not in that page, so it is ready before the page loads and works if the page can't.
 */
function ChatSection({ ChatPage, children }: { ChatPage?: ChatPageView | null; children?: ReactNode }) {
  const [mode, save, note] = useStoredSetting(getChatEffectsMode, setChatEffectsMode)
  const [motion] = useStoredSetting(getPanelMotion, setPanelMotion)
  const seen = mode === 'all' && motion === 'still' ? 'colours' : mode
  const row = (
    <div className="pulse-sw-card">
      {/* Nothing is claimed, and nothing can be picked, until the stored value arrives. */}
      <ToggleRow id="chatEffects" hint={seen && CHAT_EFFECTS_SEEN[seen]} note={note} checked={mode === 'all' || mode === 'colours'} disabled={!mode} onChange={on => save(on ? 'all' : 'off')} />
    </div>
  )
  return <>{ChatPage ? <ChatPage mode={seen ?? 'all'}>{row}</ChatPage> : row}{children}</>
}

/** Where Catch up is offered (Aron's pick, 30 Dec): the panel's card, the bar on the player, both or neither. */
const CATCH_UP_OPTIONS: ReadonlyArray<ChoiceOption<CatchUpPlace>> = [
  { value: 'both', label: 'Both' }, { value: 'panel', label: 'Panel' }, { value: 'player', label: 'Player' }, { value: 'off', label: 'Off' },
]
function CatchUpRow() {
  const [place, save, note] = useStoredSetting(getCatchUp, setCatchUp)
  return (
    <div className="pulse-sw-field pulse-sw-four" data-sw-row="catchUp">
      <span>{t(ROWS.catchUp.label)}<span className="pulse-sw-hint">{t(ROWS.catchUp.hint)}</span>{note}</span>
      <ChoicePicker kind="density" groupLabel={ROWS.catchUp.label} options={CATCH_UP_OPTIONS} value={place} onChange={save} />
    </div>
  )
}

/** Theatre mode drawn small: the video, and chat beside it or over it. */
const theatreDrawing = (chat: TheatreChat) => <><span className="pulse-look-mini pulse-over-mini" data-chat={chat} aria-hidden="true"><b><i /><i /><i /><i /></b></span><PickedTick /></>
const THEATRE_OPTIONS: ReadonlyArray<ChoiceOption<TheatreChat>> = [
  { value: 'beside', label: 'Beside the video', icon: theatreDrawing('beside') },
  { value: 'glass', label: 'Glass', icon: theatreDrawing('glass') },
  { value: 'clear', label: 'Fully clear', icon: theatreDrawing('clear') },
]
function TheatreChatField() {
  const [chat, save, note] = useStoredSetting(getTheatreChat, setTheatreChat)
  return (
    <div className="pulse-sw-card">
      <p className="pulse-sw-ct">{t(ROWS.theatreChat.label)}</p>
      <div className="pulse-sw-field" data-sw-row="theatreChat">
        <ChoicePicker kind="tile" groupLabel={ROWS.theatreChat.label} options={THEATRE_OPTIONS} value={chat} onChange={save} />
        <p className="pulse-sw-hint">{t(ROWS.theatreChat.hint)}</p>
        {note}
      </div>
    </div>
  )
}

interface SwitchProps {
  hint?: string
  /** Under the hint: a load or save problem. */
  note?: ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => unknown
}

/** A switch row from the index: its label and hint are the row's. */
function ToggleRow({ id, label, hint, ...rest }: SwitchProps & { id: RowId; label?: string }) {
  const row = ROWS[id]
  return <SwitchRow row={id} label={label ?? row.label} hint={hint ?? ('hint' in row ? row.hint : undefined)} {...rest} />
}

/**
 * One switch row: the whole row is its label, so a click anywhere on it
 * switches. The switch is named by the label alone; the hint describes it.
 */
export function SwitchRow({ row, label, hint, note, checked, disabled = false, onChange }: SwitchProps & { row?: string; label: string }) {
  const inputId = useId()
  return (
    <label className="pulse-sw-row" htmlFor={inputId} data-sw-row={row} data-disabled={disabled || undefined}>
      <span><span id={`${inputId}-name`}>{t(label)}</span>{hint ? <span className="pulse-sw-hint" id={`${inputId}-hint`}>{t(hint)}</span> : null}{note}</span>
      <input id={inputId} type="checkbox" className="pulse-settings-toggle" checked={checked} disabled={disabled}
        aria-labelledby={`${inputId}-name`} aria-describedby={hint ? `${inputId}-hint` : undefined}
        onChange={event => void onChange(event.target.checked)} />
    </label>
  )
}

/** A row that opens its place on the StreamPulse page (↗). */
function PageRow({ id, openOnPage, opening }: { id: RowId; openOnPage: OpenOnPage; opening: boolean }) {
  const row = ROWS[id]
  if (!('opens' in row)) return null
  return (
    <button type="button" className="pulse-sw-row" data-sw-row={id} data-settings-host-cta={row.opens} disabled={opening} onClick={() => openOnPage(row.opens)}>
      <span>{t(row.label)}{'hint' in row ? <span className="pulse-sw-hint">{t(row.hint)}</span> : null}</span>
      <Icon d={OUT} />
    </button>
  )
}

/** A link to a StreamPulse web page, in a new tab. */
/** A website link in a new tab, named by its label and described by its hint, as a switch row is. */
function WebRow({ id, href }: { id: RowId; href: string }) {
  const row = ROWS[id]
  const ids = useId()
  const hint = 'hint' in row ? row.hint : null
  return (
    <a className="pulse-sw-row" data-sw-row={id} href={href} target="_blank" rel="noopener noreferrer"
      aria-labelledby={`${ids}-name`} aria-describedby={hint ? `${ids}-hint` : undefined}>
      <span><span id={`${ids}-name`}>{t(row.label)}<span className="pulse-sw-sr"> {t('(opens in a new tab)')}</span></span>{hint ? <span className="pulse-sw-hint" id={`${ids}-hint`}>{t(hint)}</span> : null}</span>
      <Icon d={OUT} />
    </a>
  )
}

type UpdateCapability = 'loading' | 'supported' | 'browser' | 'development'
const CAPABILITY_COPY: Record<UpdateCapability, string> = {
  loading: 'Checking browser update support…',
  supported: 'Automatic browser updates are enabled.',
  browser: 'Updates are managed by this browser.',
  development: 'Development builds update when rebuilt and reloaded.',
}

function UpdatesSection({ openOnPage, opening, parts }: { openOnPage: OpenOnPage; opening: boolean; parts?: PageParts }) {
  const [capability, setCapability] = useState<UpdateCapability>('loading')
  const [status, setStatus] = useState('')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    void sendBackgroundMessage({ type: 'GET_UPDATE_CHECK_CAPABILITY' }).catch(() => null).then(answer => {
      if (!mounted.current) return
      setCapability(answer && 'type' in answer && answer.type === 'UPDATE_CHECK_CAPABILITY' ? answer.supported ? 'supported' : answer.managedBy : 'browser')
    })
    return () => { mounted.current = false }
  }, [])
  async function check(): Promise<void> {
    setStatus('Checking for updates…')
    let next = 'Could not check for updates'
    try {
      const response = await sendBackgroundMessage({ type: 'CHECK_FOR_UPDATE' })
      const failure = backgroundErrorMessage(response, next)
      if (failure) next = failure
      else if ('type' in response && response.type === 'UPDATE_CHECK') {
        if (response.status === 'current') next = 'StreamPulse is up to date'
        else if (response.status === 'update_available') next = response.version ? `Update ${response.version} is available` : 'An update is available'
        else if (response.status === 'throttled') next = 'The browser is checking automatically'
        else if (response.status === 'unsupported') next = 'Updates are managed by the browser'
      }
    } catch { /* the default says it */ }
    if (mounted.current) setStatus(next)
  }
  const release = CURRENT_RELEASE
  return <>
    <div className="pulse-sw-card">
      <div className="pulse-sw-version" data-sw-row="version">
        <strong>StreamPulse {installedExtensionVersion()}</strong>
        <span className="pulse-sw-hint">{t(CAPABILITY_COPY[capability])}</span>
        {capability === 'supported' ? <button type="button" className="pulse-secondary-btn" aria-busy={status === 'Checking for updates…' || undefined} onClick={() => void check()}>{t('Check now')}</button> : null}
      </div>
      {status ? <p className="pulse-sw-hint" role="status">{t(status)}</p> : null}
      {release ? (
        <div className="pulse-sw-news" data-sw-row="whatsNew">
          <p className="pulse-sw-ct">{t(ROWS.whatsNew.label)}</p>
          <h4>{release.title}</h4>
          <ul>{releaseHighlights(release, 3).map((item, index) => <li key={index}>{item}</li>)}</ul>
          {parts?.releasePreview}
          <WebRow id="releaseNotes" href={CHANGELOG_URL} />
        </div>
      ) : null}
    </div>
    <div className="pulse-sw-card">
      <WebRow id="help" href={HELP_LINKS.help} />
      <WebRow id="serviceStatus" href={HELP_LINKS.status} />
      <WebRow id="discord" href={COMMUNITY_LINKS.discord} />
      <WebRow id="github" href={GITHUB_REPO_URL} />
      <FeedbackButton><span>{t(ROWS.feedback.label)}<span className="pulse-sw-hint">{t(ROWS.feedback.hint)}</span></span><Icon d={ON} /></FeedbackButton>
      {parts ? null : <PageRow id="inTheWorks" openOnPage={openOnPage} opening={opening} />}
    </div>
    {parts ? <div data-sw-row="inTheWorks">{parts.inTheWorks}</div> : null}
  </>
}

// ---- Chart (board chart-looks-2dec, ★Q), as Quick settings had it ----

const COLOUR_NAMES: Record<ChartColours, string> = { today: 'Today', cash: 'Cash', signal: 'Signal', colorblind: 'Colorblind', mono: 'Mono', custom: 'Custom' }
const STYLE_NAMES: Record<ChartStyle, string> = { lines: 'Lines', areas: 'Areas', bars: 'Bars', both: 'Lines + bars' }
const LANES = ['Chat', 'Emotes', 'Viewers'] as const

const Stripes = ({ colours }: { colours: readonly string[] }) => (
  <span className="pulse-sw-stripes" aria-hidden="true">{colours.map((colour, index) => <i key={index} style={{ background: colour }} />)}</span>
)

// A small line, bar or area picture per style (22 x 14).
const STYLE_LINE = 'M1 11 6 7l4 2 5-6 6 3'
const StyleIcon = ({ style }: { style: ChartStyle }) => (
  <svg viewBox="0 0 22 14" width="22" height="14" aria-hidden="true" focusable="false" style={{ flex: 'none' }}>
    {style === 'bars' || style === 'both'
      ? [8, 5, 7, 2, 5].map((top, index) => <rect key={index} x={1 + index * 4} y={top} width="3" height={14 - top} rx="0.6" fill="currentColor" opacity={style === 'bars' ? 0.75 : 0.35} />)
      : null}
    {style === 'areas' ? <path d={`${STYLE_LINE}V14H1Z`} fill="currentColor" opacity="0.28" /> : null}
    {style === 'bars' ? null : <path d={STYLE_LINE} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />}
  </svg>
)
const STYLE_OPTIONS: ReadonlyArray<ChoiceOption<ChartStyle>> = (['lines', 'areas', 'bars', 'both'] as const)
  .map(value => ({ value, label: STYLE_NAMES[value], icon: <StyleIcon style={value} /> }))
const WEIGHT_OPTIONS: ReadonlyArray<ChoiceOption<ChartWeight>> = [
  { value: 'thin', label: 'Thin' },
  { value: 'regular', label: 'Regular' },
  { value: 'bold', label: 'Bold' },
]

/** Neon's contrast guard (board ★D): under 3.2:1 on the chart ground, lift toward white to 3.5:1. */
function guardColour(hex: string): string {
  const rgb = [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16))
  const lum = (c: number[]) => c.reduce((sum, v, i) => {
    const s = v / 255
    return sum + [0.2126, 0.7152, 0.0722][i]! * (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
  }, 0)
  const ground = lum([13, 13, 18])
  const ratio = (c: number[]) => (lum(c) + 0.05) / (ground + 0.05)
  if (ratio(rgb) >= 3.2) return hex
  const toward = (t: number) => rgb.map(v => v + (255 - v) * t)
  let low = 0
  let high = 1
  for (let step = 0; step < 14; step++) {
    const mid = (low + high) / 2
    if (ratio(toward(mid)) >= 3.5) high = mid
    else low = mid
  }
  return `#${toward(high).map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`
}

/** One custom lane colour. It saves once the picker rests, as the colour the chart can show. */
function ColourRow({ name, value, onPick }: { name: string; value: string; onPick: (hex: string) => void }) {
  const [draft, setDraft] = useState(value)
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const shown = guardColour(draft)
  return (
    <label className="pulse-sw-row">
      <span>{name}{shown !== draft ? <span className="pulse-sw-hint">Too dark on the chart. Shown as {shown}.</span> : null}</span>
      <input
        type="color"
        className="pulse-sw-color"
        value={draft}
        onChange={event => {
          const next = event.target.value
          setDraft(next)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => onPick(guardColour(next)), 250)
        }}
      />
    </label>
  )
}

function Field({ id, name, children, className }: { id: RowId; name?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className ? `pulse-sw-field ${className}` : 'pulse-sw-field'} data-sw-row={id}>
      <span>{t(ROWS[id].label)}{name ? <> · <span className="pulse-settings-choice-name">{name}</span></> : null}</span>
      {children}
    </div>
  )
}

function ChartSection() {
  const look = useChartLook()
  const [retry, setRetry] = useState<Partial<ChartLook>>()
  const save = (change: Partial<ChartLook>) => {
    setRetry(undefined)
    void saveChartLook({ ...look, ...change }).then(ok => { if (!ok) setRetry(change) })
  }
  const colourOptions: ReadonlyArray<ChoiceOption<ChartColours>> = (Object.keys(COLOUR_NAMES) as ChartColours[]).map(value => ({
    value,
    label: COLOUR_NAMES[value],
    icon: <Stripes colours={value === 'custom' ? look.custom : CHART_PALETTES[value]} />,
  }))
  return <>
    <div className="pulse-sw-card">
      {retry ? <span role="alert" className="pulse-save-failure">{t('Chart change didn’t save.')} <button type="button" className="pulse-link-btn" onClick={() => save(retry)}>{t('Retry')}</button></span> : null}
      <Field id="colours" name={t(COLOUR_NAMES[look.colours])}>
        <ChoicePicker kind="look" groupLabel="Chart colours" options={colourOptions} value={look.colours} onChange={colours => save({ colours })} />
      </Field>
      {look.colours === 'custom' ? LANES.map((name, lane) => (
        <ColourRow key={name} name={name} value={look.custom[lane]} onPick={hex => save({ custom: look.custom.map((colour, index) => index === lane ? hex : colour) as ChartLook['custom'] })} />
      )) : null}
      <Field id="style" name={t(STYLE_NAMES[look.style])}>
        <ChoicePicker kind="look" groupLabel="Chart style" options={STYLE_OPTIONS} value={look.style} onChange={style => save({ style })} />
      </Field>
      <Field id="weight" className="pulse-sw-three">
        <ChoicePicker kind="density" groupLabel="Line weight" options={WEIGHT_OPTIONS} value={look.weight} onChange={weight => save({ weight })} />
      </Field>
    </div>
    <div className="pulse-sw-card">
      {SWITCH_ROWS.map(key => <ToggleRow key={key} id={key} checked={look[key]} onChange={on => save({ [key]: on })} />)}
    </div>
  </>
}
