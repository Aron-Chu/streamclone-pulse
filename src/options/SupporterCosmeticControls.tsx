import { SupporterActionButton } from './SupporterActionButton.tsx'
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { FINISH_INTENT_TTL_MS, supporterPerksAllowed, type SupporterEntitlement, type SupporterCosmetics } from '../shared/supporterAccount.ts'
import { DEFAULT_PULSE_WALLPAPER, setPulseWallpaper, setSupporterLookExtras, type PulseWallpaperFrost, type PulseWallpaperPreference } from '../shared/storage.ts'
import { frostAlpha } from '../ui/panelFrost.ts'
import {
  LOOK_STYLES,
  MAX_SAVED_LOOKS,
  SAMPLE_LOOK,
  STARTER_LOOKS,
  lookExtras,
  lookExtrasOf,
  lookName,
  starterName,
  lookStorage,
  sameExtras,
  sameLook,
  SUPPORTER_MOTIONS,
  type SupporterLook,
  type LookStyle,
  type SupporterLookExtras,
} from '../shared/supporterLook.ts'
import type { SupporterTenure } from '../shared/supporterPaint.ts'
import { finishVars } from '../supporter/kit.ts'
import { PulseSectionCard } from '../ui/PulseSectionCard.tsx'
import { SUPPORTER_FINISH_OPTIONS } from '../ui/supporterFinish.ts'
import { PulseBannerBackdrop, PulseBannerLoadError, usePulseBanner } from '../ui/PulseBanner.tsx'
import { usePulseWallpaper } from '../ui/PulseWallpaper.tsx'
import type { CardStage } from './SupporterCard.tsx'
import { SupporterLock } from './SupporterCardTag.tsx'
import { SupporterLookPreview } from './SupporterLookPreview.tsx'
import { SupporterMotionField, useSavedLooks, useSupporterPaintStyle } from './SupporterPaintStyleFields.tsx'
import { NoSavedEmotes, PaintFollowsRow, SupporterWallpaperLibrary, WALLPAPER_COUNT, WallpaperCanvas, usePaintFollows, wallpaperRecipe } from './SupporterWallpaperField.tsx'
import { PillRange } from './PillRange.tsx'

/** The Trying line's second line (A1, 30 Nov), word for word from the board. */
export const TRYING_HERE_ONLY = "Only here. Your Twitch panel doesn't change."

type Finish = SupporterCosmetics['finish']
/**
 * Where anyone who isn't a Supporter starts, and what Reset brings back (A,
 * 1 Dec): the board's banner, Swirling stars behind the sample in Glass, the
 * Paint it looks best in, with Emote rain, which stays a Supporter look.
 */
const START_LOOK: SupporterLook = { ...SAMPLE_LOOK, finish: 'glass', style: 'rain' }
const START_EXTRAS: SupporterLookExtras = { motion: START_LOOK.motion, backdrop: START_LOOK.backdrop, intensity: START_LOOK.intensity, style: START_LOOK.style }
// The banner's wallpaper, its cards shaded 78% as on the board (A, 1 Dec).
const START_WALLPAPER: PulseWallpaperPreference = { ...DEFAULT_PULSE_WALLPAPER, key: 'swirl', scrim: 78 }
/** The banner's one button while Supporter isn't on sale (A, 1 Dec). */
export const TRY_THE_LOOKS = 'Try the looks'
/** The backdrop's styles as Quick settings lists them, then Off. */
const STYLE_CHOICES = [...LOOK_STYLES, { value: 'off', label: 'Off' }] as const
// What each style does, under its name on its tile (S1, 29 Nov).
const STYLE_HINTS: Record<typeof STYLE_CHOICES[number]['value'], string> = {
  afterglow: 'A line of light that answers chat',
  rain: 'Pulse faces float down behind the title',
  drift: 'Pulse marks behind the title',
  off: 'No backdrop',
}
/** The library's tabs (S1, 29 Nov): Wallpaper first, as on the board. */
const LIBRARY_TABS = [
  { id: 'wallpaper', label: 'Wallpaper' },
  { id: 'look', label: 'Look & paint' },
  { id: 'style', label: 'Header style' },
] as const
type LibraryTab = typeof LIBRARY_TABS[number]['id']
/** A look that needs Supporter: any paint or backdrop. Quiet, the free theme with no backdrop, does not. */
const supporterOnly = (look: SupporterLook) => look.finish !== null || look.backdrop
/** Two wallpaper settings that look the same: with none worn, its pattern and shade do not matter. */
const sameWallpaper = (a: PulseWallpaperPreference, b: PulseWallpaperPreference) => a.key === b.key && (a.key === null || (a.seed === b.seed && a.scrim === b.scrim && (a.frost ?? 'adapt') === (b.frost ?? 'adapt') && !a.still === !b.still))

/**
 * The "Your look" studio, in one column (A, 1 Dec): the banner is the
 * sample. The wallpaper being tried fills the Supporter banner and the small
 * panel at its right wears the look being tried (paint, motion and header
 * style), so every click shows at once and nothing saves until the look is
 * equipped. Anyone who isn't a Supporter starts on the board's look
 * (START_LOOK). Under it one library at full width in three tabs: Wallpaper, Look &
 * paint (looks as tiles, then Paint and Motion as rows, then Paint follows the
 * wallpaper) and Header style, which
 * offers what Quick settings offers: Afterglow, Emote rain, Drift or Off.
 * While Supporter is not yours, each Supporter look wears a lock; the lock is a
 * mark, not a wall, and any look still tries on click. The wallpaper is a still
 * picture behind the panel, drawn in the Paint being tried; it is not part of
 * saved looks or a choice made before Supporter starts, and Equip look keeps
 * it with the rest. Looks offers ready-made starters and, for Supporters,
 * up to four saved looks. The crest is earned, shown under every paint and
 * never chosen. The preview draws with the overlay's own paint, crest and
 * backdrop styles, so nothing promises a look the extension does not render.
 *
 * A Supporter's Equip look saves the paint to the server (when it changed),
 * then the motion and backdrop to this browser profile in one write; what is
 * shown as saved is only ever what was stored, and Revert drops the draft.
 * Everyone else starts on the sample look, may try any look, and (while the
 * card is on sale) choose one to apply when Supporter starts: the worker keeps
 * the whole look with that choice, and the profile's own settings are
 * untouched until it is applied. Anywhere the card is not on sale nothing new
 * is saved.
 *
 * While a non-Supporter tries something here (a wallpaper, look, paint or header
 * style other than the one they started on), one Trying line sits under the
 * banner (A1, 30 Nov): what is being tried, "Only here. Your Twitch panel
 * doesn't change.", and Reset, which puts all three back. Nothing here reaches
 * the Twitch panel: the hour-long try-on there is gone. Supporters never see
 * the line: Equip look keeps what they try.
 */
export function SupporterCosmeticControls({ entitlement, unavailable = false, onSale = false, tenure, onSaved, card }: {
  entitlement: SupporterEntitlement | null
  /** With `entitlement` null: the status could not be read, rather than still loading. */
  unavailable?: boolean
  /** The card's rule: checkout open, to a Twitch account, in a build with Twitch sign-in. */
  onSale?: boolean
  /** The crest the preview wears: a Supporter's own, or the sample's. */
  tenure: SupporterTenure
  onSaved?: (cosmetics: SupporterCosmetics) => void
  /** Seen in chat is offered; the banner's panel no longer says so (S1), Seen in chat's own card does. */
  seenInChat?: boolean
  /** The Supporter card, drawn above Looks with the sample as its stage (A, 1 Dec); left out, the sample stands alone. */
  card?: (stage: CardStage) => ReactNode
}) {
  const banner = usePulseBanner()
  const paint = useSupporterPaintStyle()
  const saved = useSavedLooks()
  const storedWallpaper = usePulseWallpaper()
  // Nothing is presumed while the first answer is pending: a finish shown as
  // chosen then is one the person chose.
  const [finish, setFinish] = useState<Finish | null>(null)
  const [appliedFinish, setAppliedFinish] = useState<Finish | null>(null)
  // Motion, backdrop and intensity being tried; null follows the base look.
  const [extrasDraft, setExtrasDraft] = useState<SupporterLookExtras | null>(null)
  // The wallpaper being tried; null follows the one saved (none, without perks).
  const [wallpaperDraft, setWallpaperDraft] = useState<PulseWallpaperPreference | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const generation = useRef(0)
  const pending = useRef(false)
  const savedCosmetics = useRef<SupporterCosmetics | null>(null)
  // An explicit choice made before membership is verified. The worker keeps it
  // privately and applies it once the server grants Supporter access.
  const [intent, setIntent] = useState<SupporterCosmetics['finish'] | null>(null)
  const [intentSetAt, setIntentSetAt] = useState<number | null>(null)
  // The motion and backdrop saved with that choice (absent on a choice saved before they were).
  const [intentLook, setIntentLook] = useState<SupporterLookExtras | null>(null)
  const [intentBusy, setIntentBusy] = useState(false)
  const allowed = supporterPerksAllowed(entitlement)
  const entitlementState = entitlement?.state
  const entitlementStatus = entitlement?.state === 'ready' ? entitlement.status : undefined
  const cosmetics = entitlement?.state === 'ready' ? entitlement.cosmetics : undefined
  // Loading, or a background read that could not confirm the last status: the
  // controls pause rather than switching to the pre-purchase mode, and the
  // user's selection is kept.
  const unknown = entitlement === null
  // Settings re-read membership by themselves now (after a purchase, a save or
  // a signal), so only a change to access or the applied finish may replace an
  // unsaved selection; a refreshed date, a support count or a brief unknown
  // read must not.
  const appliedKey = unknown ? null : JSON.stringify([entitlementState, entitlementStatus, allowed, cosmetics?.enabled ?? null, cosmetics?.finish ?? null])
  const lastAppliedKey = useRef<string | null>(null)
  // Access as last confirmed. A read that could not confirm it (the unknown
  // gap of a quiet re-check that failed and recovered) is not a change, so a
  // save in flight keeps its acknowledgment through it.
  const accessKey = unknown ? null : JSON.stringify([entitlementState, entitlementStatus, allowed])
  const lastAccessKey = useRef<string | null>(null)
  useEffect(() => {
    if (accessKey === null) return
    if (accessKey !== lastAccessKey.current) savedCosmetics.current = null
    lastAccessKey.current = accessKey
  }, [accessKey])
  // A finish chosen before the first answer arrives.
  const chosenWhileChecking = useRef(false)
  useEffect(() => {
    if (appliedKey === null || appliedKey === lastAppliedKey.current) return
    const firstAnswer = lastAppliedKey.current === null
    lastAppliedKey.current = appliedKey
    const activeFinish = allowed && cosmetics?.enabled ? cosmetics.finish : null
    setAppliedFinish(activeFinish)
    const acknowledgment = savedCosmetics.current
    // Our own save, seen here before or after its response arrives (the
    // worker's change signal can win that race), keeps its confirmation and
    // its in-flight result.
    if (acknowledgment && acknowledgment.enabled === cosmetics?.enabled && acknowledgment.finish === cosmetics?.finish) return
    // A remote change replaces both the draft and the applied preview, and an
    // in-flight save from before it no longer applies.
    savedCosmetics.current = null
    generation.current++
    pending.current = false
    setBusy(false)
    // The first answer keeps what the person chose while it was pending; after
    // that, a change to access or the applied finish replaces the draft.
    // Without perks the try-on starts on the board's look (START_LOOK).
    if (!(firstAnswer && chosenWhileChecking.current)) setFinish(allowed ? activeFinish : START_LOOK.finish)
    setExtrasDraft(null)
    setWallpaperDraft(null)
    setNotice('')
  }, [appliedKey])
  // A save in flight belongs to this view only.
  useEffect(() => () => { generation.current++ }, [])
  // Read the saved choice only while it could still matter, and only once.
  const intentRead = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    if (allowed || unknown || intentRead.current) return
    intentRead.current = true
    void Promise.resolve(globalThis.chrome?.runtime?.sendMessage?.({ type: 'SUPPORTER_FINISH_INTENT' }))
      .then(response => {
        if (!mounted.current || response?.type !== 'SUPPORTER_FINISH_INTENT') return
        setIntent(response.finish)
        setIntentSetAt(typeof response.setAt === 'number' ? response.setAt : null)
        setIntentLook(response.finish ? lookExtrasOf(response.look) : null)
        if (response.finish) setFinish(current => current === START_LOOK.finish ? response.finish : current)
      })
      .catch(() => { /* No saved choice is shown when the worker is unavailable. */ })
  }, [allowed, unknown])
  // Once access is verified the worker has applied (and cleared) the choice.
  useEffect(() => { if (allowed) { setIntent(null); setIntentLook(null) } }, [allowed])
  async function chooseForLater(value: SupporterCosmetics['finish'] | null) {
    if (intentBusy || unknown || (tryOnly && value !== null)) return
    setIntentBusy(true)
    setNotice('')
    // The look stays as tried while the choice saves, and after it is cleared.
    setExtrasDraft(extras)
    try {
      // Motion and backdrop travel with the choice and wait in the worker, so
      // clearing it leaves nothing behind in this profile's settings.
      const response = await chrome.runtime.sendMessage(value === null ? { type: 'SUPPORTER_FINISH_INTENT', finish: null } : { type: 'SUPPORTER_FINISH_INTENT', finish: value, look: extras })
      if (response?.type !== 'SUPPORTER_FINISH_INTENT') throw new Error('worker unavailable')
      setIntent(response.finish)
      setIntentSetAt(typeof response.setAt === 'number' ? response.setAt : null)
      setIntentLook(response.finish ? lookExtrasOf(response.look) : null)
      const label = SUPPORTER_FINISH_OPTIONS.find(option => option.id === response.finish)?.label
      setNotice(response.finish && label ? `${label} will be applied when your Supporter membership is confirmed.` : value === null ? 'Saved choice cleared.' : 'Could not save this choice. Please try again.')
    } catch {
      setNotice('Could not save this choice. Please try again.')
    } finally {
      setIntentBusy(false)
    }
  }
  const intentLabel = SUPPORTER_FINISH_OPTIONS.find(option => option.id === intent)?.label
  // The choice for when Supporter starts follows the card: only where the card
  // is on sale. Anywhere else (closed or unconfirmed checkout, a failed read, a
  // signed-out browser, an account that is not a Twitch account) keeps the
  // closed try-on: nothing new saved, no claim either way, and an earlier
  // choice can still be removed.
  const tryOnly = !allowed && !unknown && !onSale
  const intentExpiresAt = intentSetAt === null ? null : intentSetAt + FINISH_INTENT_TTL_MS
  const savedEarlier = intentLabel && intentExpiresAt !== null && intentExpiresAt >= Date.now()
    ? { label: intentLabel, date: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(intentExpiresAt) }
    : null

  // What this profile has saved (or the pending choice holds), and the look being tried.
  const stored = lookExtras(paint.style, banner.value)
  const base = allowed ? stored : intent ? intentLook ?? stored : START_EXTRAS
  const extras = extrasDraft ?? base
  const look: SupporterLook = { finish, ...extras }
  const extrasChanged = !sameExtras(extras, base)
  // Until membership is known no wallpaper is presumed: a Supporter's own comes from storage.
  const wallpaperBase = allowed ? storedWallpaper : unknown ? DEFAULT_PULSE_WALLPAPER : START_WALLPAPER
  const wallpaper = wallpaperDraft ?? wallpaperBase
  const wallpaperChanged = !sameWallpaper(wallpaper, wallpaperBase)
  const dirty = finish !== appliedFinish || extrasChanged || wallpaperChanged
  // What a non-Supporter started on, and what Reset brings back: the saved choice, or the board's look.
  const startFinish = intent ?? START_LOOK.finish
  const tryingHere = finish !== startFinish || extrasChanged || wallpaperChanged
  // A draft that now matches what is saved follows it again, so a change made
  // elsewhere (quick settings, another window) shows here.
  const baseKey = `${base.motion}|${base.backdrop}|${base.intensity}|${base.style ?? ''}`
  useEffect(() => {
    if (allowed || intent) setExtrasDraft(draft => draft && sameExtras(draft, base) ? null : draft)
  }, [baseKey, allowed, intent])
  const wallpaperBaseKey = `${wallpaperBase.key ?? ''}|${wallpaperBase.seed}|${wallpaperBase.scrim}|${wallpaperBase.frost ?? ''}|${wallpaperBase.still ? 'still' : ''}`
  useEffect(() => {
    setWallpaperDraft(draft => draft && sameWallpaper(draft, wallpaperBase) ? null : draft)
  }, [wallpaperBaseKey])

  // The sample's cards frost over its wallpaper as the panel's do (panelFrost.ts): Shade is the floor, Frost picks Adapts or Steady.
  const [sampleStage, setSampleStage] = useState<HTMLDivElement | null>(null)
  const [samplePaint, setSamplePaint] = useState<{ canvas: HTMLCanvasElement | null; count: number }>({ canvas: null, count: 0 })
  const onSamplePaint = useCallback((canvas: HTMLCanvasElement) => setSamplePaint(last => ({ canvas, count: last.count + 1 })), [])
  useSampleFrost(sampleStage, samplePaint.canvas, samplePaint.count, wallpaper.frost ?? 'adapt', wallpaper.scrim)
  // Play sample: the stage's Moving wallpaper plays its sample pace again.
  const [samplePlays, setSamplePlays] = useState(0)
  const playSample = useCallback(() => setSamplePlays(count => count + 1), [])

  const studio = useRef<HTMLDivElement>(null)
  const equipButton = useRef<HTMLButtonElement>(null)
  const revertButton = useRef<HTMLButtonElement>(null)
  const focusLookAfterSave = useRef(false)
  // The Equip and Revert buttons leave once the draft is saved or dropped:
  // focus moves to the look now worn instead of the page. :scope keeps the
  // match inside the studio: the Settings page around it is a tabpanel too.
  useEffect(() => {
    if (!busy && !dirty && focusLookAfterSave.current) {
      focusLookAfterSave.current = false
      studio.current?.querySelector<HTMLInputElement>(':scope > [role="tabpanel"]:not([hidden]) input:checked')?.focus()
    }
  }, [busy, dirty])
  const [tab, setTab] = useState<LibraryTab>('wallpaper')
  const tabIds = useId()
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([])
  /** Arrow keys, Home and End move along the tabs and open the one they reach, as My Moments' tabs do. */
  function tabKey(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    const last = LIBRARY_TABS.length - 1
    const next = event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
        : event.key === 'Home' ? 0 : event.key === 'End' ? last : null
    if (next === null) return
    event.preventDefault()
    setTab(LIBRARY_TABS[next].id)
    tabButtons.current[next]?.focus()
  }

  // The paint a wallpaper pick set (Paint follows the wallpaper). The Trying bar counts it as part of
  // that wallpaper until a paint or look is picked by hand.
  const [paintFromPick, setPaintFromPick] = useState<Finish | null | undefined>(undefined)
  // Paint follows the wallpaper: its row is in Look & paint (A, 1 Dec), and the Wallpaper tab follows it.
  const [follows, setFollows] = usePaintFollows()
  function selectFinish(value: Finish | null) {
    if (unknown) return
    if (lastAppliedKey.current === null) chosenWhileChecking.current = true
    setFinish(value)
    setPaintFromPick(undefined)
    setNotice('')
  }
  /** A paint from the wallpaper library: tried like any paint, and remembered as the wallpaper's when it is one's own.
   *  Back brings a step's paint back as it was then: the wallpaper's own, or one picked by hand. */
  function selectWallpaperPaint(value: Finish | null, fromWallpaper: boolean) {
    if (unknown) return
    selectFinish(value)
    if (fromWallpaper) setPaintFromPick(value)
  }
  function setExtras(next: SupporterLookExtras) {
    if (unknown) return
    setExtrasDraft(next)
    setNotice('')
  }
  function chooseLook(next: SupporterLook) {
    const { finish: nextFinish, ...nextExtras } = next
    selectFinish(nextFinish)
    // An older saved look names no style: it keeps the style the backdrop has now.
    const kept = nextExtras.backdrop && !nextExtras.style && extras.backdrop ? extras.style : undefined
    setExtras(kept ? { ...nextExtras, style: kept } : nextExtras)
  }
  /** Off turns the backdrop off; a style turns it on in that style. */
  function chooseStyle(value: LookStyle | 'off') {
    if (value === 'off') setExtras({ motion: extras.motion, backdrop: false, intensity: extras.intensity })
    else setExtras({ ...extras, backdrop: true, style: value })
  }
  const styleValue: LookStyle | 'off' = extras.backdrop ? extras.style ?? 'afterglow' : 'off'
  function chooseWallpaper(next: PulseWallpaperPreference) {
    if (unknown) return
    setWallpaperDraft(next)
    setNotice('')
  }
  async function equip() {
    if (!allowed || pending.current || !dirty || !banner.ready) return
    const current = generation.current
    const finishChanged = finish !== appliedFinish
    const cosmetics: SupporterCosmetics = { enabled: finish !== null, finish: finish ?? 'glass' }
    let finishSaved = !finishChanged
    pending.current = true
    setBusy(true)
    setNotice('')
    try {
      if (finishChanged) {
        // Expect our own acknowledgment before asking, so a refresh it causes is recognised.
        savedCosmetics.current = cosmetics
        const response = await chrome.runtime.sendMessage({ type: 'SUPPORTER_COSMETICS', ...cosmetics })
        if (current !== generation.current) return
        if (response?.type !== 'SUPPORTER_COSMETICS' || !response.ok) {
          savedCosmetics.current = null
          setNotice('Could not save. Refresh your Supporter status and try again.')
          return
        }
        finishSaved = true
        setAppliedFinish(finish)
        onSaved?.(cosmetics)
      }
      // Read back what is stored at this moment and written in one go; the
      // studio shows them as saved only once storage reports them.
      if (extrasChanged) await setSupporterLookExtras(extras)
      if (wallpaperChanged) await setPulseWallpaper(wallpaper)
      if (current !== generation.current) return
      focusLookAfterSave.current = document.activeElement === equipButton.current
      const wornWallpaper = wallpaperRecipe(wallpaper.key)
      setNotice(`Equipped: ${lookName(look)}${wornWallpaper ? ` · ${wornWallpaper.name} wallpaper` : ''}.`)
    } catch {
      if (current === generation.current) {
        if (!finishSaved) savedCosmetics.current = null
        // A paint the server saved is worn everywhere; the draft keeps motion,
        // backdrop and wallpaper, so Equip look retries just those and Revert
        // shows what is worn now.
        setNotice(finishChanged && finishSaved ? 'Your paint saved, but the rest of your look did not. Try Equip look again.' : 'Could not save. Please try again.')
      }
    } finally {
      if (current === generation.current) {
        pending.current = false
        setBusy(false)
      }
    }
  }
  /** Try the looks (A, 1 Dec): the library comes to the top and its open tab takes focus. */
  const libraryHead = useRef<HTMLDivElement>(null)
  function tryLooks() {
    libraryHead.current?.scrollIntoView({ block: 'start' })
    tabButtons.current[LIBRARY_TABS.findIndex(item => item.id === tab)]?.focus({ preventScroll: true })
  }
  /** Reset (the Trying line): wallpaper, look and header style back to the start. */
  function reset() {
    setFinish(startFinish)
    setPaintFromPick(undefined)
    setExtrasDraft(null)
    setWallpaperDraft(null)
    setNotice('')
    // The line leaves with its button: focus goes to the open tab of Looks.
    tabButtons.current[LIBRARY_TABS.findIndex(item => item.id === tab)]?.focus()
  }
  function revert() {
    if (busy) return
    focusLookAfterSave.current = document.activeElement === revertButton.current
    setFinish(appliedFinish)
    setExtrasDraft(null)
    setWallpaperDraft(null)
    setNotice('')
  }

  const isStarter = STARTER_LOOKS.some(option => sameLook(option.look, look))
  const isSaved = saved.looks.some(item => sameLook(item, look))
  const shelfFull = saved.looks.length >= MAX_SAVED_LOOKS
  const canSave = allowed && finish !== null && !isStarter && !isSaved
  async function saveLook() {
    if (!canSave || shelfFull) return
    try {
      await saved.write([...saved.looks, look])
      setNotice(`Saved ${lookName(look)} to your looks.`)
    } catch {
      setNotice("Could not save that look. Try again.")
    }
  }
  async function removeLook(item: SupporterLook) {
    const name = lookName(item)
    try {
      await saved.write(saved.looks.filter(existing => !sameLook(existing, item)))
      setNotice(`Removed ${name} from your looks.`)
      studio.current?.querySelector<HTMLInputElement>('input[name="supporter-look"]')?.focus()
    } catch {
      setNotice("Could not remove that look. Try again.")
    }
  }

  /** A Supporter's paint chips: the one in use, and the one being tried. */
  const chip = (id: Finish | null) => !allowed ? null : <>
    {id === appliedFinish ? <small data-chip="equipped"> · Equipped</small> : null}
    {id === finish && finish !== appliedFinish ? <span className="pulse-supporter-tile-chip" data-chip="previewing">Previewing</span> : null}
  </>
  // The preview draws exactly what equipping would store.
  const preview = lookStorage(extras, paint.style, banner.value)
  // The preview wears a Supporter's own look, the sample, or a look being tried; unlabelled while membership is unknown.
  const shown = unknown ? undefined : allowed ? (dirty ? 'trying' : 'own') : sameLook(look, START_LOOK) && !wallpaperChanged ? 'sample' : 'trying'

  let action: ReactNode = null
  if (unknown) {
    action = <span className="pulse-supporter-detail">{unavailable ? 'Supporter status unavailable' : 'Checking Supporter status…'}</span>
  } else if (allowed) {
    action = dirty || busy ? <>
      <SupporterActionButton ref={equipButton} type="button" disabled={busy || !banner.ready} aria-busy={busy} onClick={() => void equip()}>
        {busy ? 'Saving...' : 'Equip look'}
      </SupporterActionButton>
      <SupporterActionButton ref={revertButton} type="button" disabled={busy} onClick={revert}>Revert</SupporterActionButton>
    </> : null
  } else if (!tryOnly) {
    const chosen = finish !== null && finish === intent && !extrasChanged
    // The banner's start look needs no choice (A, 1 Dec): the offer waits for a paint or look tried.
    const offer = finish !== null && !chosen && (finish !== startFinish || extrasChanged)
    action = offer || intent ? <>
      {offer ? <SupporterActionButton type="button" disabled={intentBusy} aria-busy={intentBusy} onClick={() => void chooseForLater(finish)}>
        {intentBusy ? 'Saving...' : 'Use this look when Supporter starts'}
      </SupporterActionButton> : null}
      {intent ? <SupporterActionButton aria-busy={intentBusy || undefined} type="button" disabled={intentBusy} onClick={() => void chooseForLater(null)}>Clear choice</SupporterActionButton> : null}
    </> : null
  }

  const locked = !allowed && !unknown
  const lock = locked ? <SupporterLock /> : null
  const title = banner.value.title || 'StreamPulse'
  const wornWallpaper = wallpaperRecipe(wallpaper.key)
  // The Trying line: only for someone who is not a Supporter, while they try something.
  const trying = locked && tryingHere
  // It names only what is being tried, by its own label: the wallpaper, the
  // look (a starter by name, else its paint and motion) and the header style.
  // A paint the wallpaper pick set (Paint follows the wallpaper) is part of the
  // wallpaper, so picking only a wallpaper reads as just its name. A paint or
  // look picked by hand is always named, even when it matches the wallpaper's.
  // The banner's own wallpaper (Swirling stars, A 1 Dec) is the start, so it is
  // named only once changed, and taking it off reads as Wallpaper off.
  const paintFromWallpaper = wornWallpaper !== null && paintFromPick === finish && (wornWallpaper.paint === 'none' ? null : wornWallpaper.paint) === finish
  const finishTried = finish !== startFinish && !paintFromWallpaper
  const motionTried = extras.motion !== base.motion
  const styleTried = extras.backdrop !== base.backdrop || (extras.backdrop && (extras.intensity !== base.intensity || (extras.style ?? 'afterglow') !== (base.style ?? 'afterglow')))
  const starterTried = finishTried || motionTried ? starterName(look) : undefined
  const styleLabel = STYLE_CHOICES.find(option => option.value === styleValue)?.label ?? 'Afterglow'
  const tried = [
    wallpaperChanged ? wornWallpaper?.name ?? 'Wallpaper off' : null,
    starterTried,
    !starterTried && finishTried ? SUPPORTER_FINISH_OPTIONS.find(option => option.id === finish)?.label ?? 'Default paint' : null,
    !starterTried && motionTried ? `${SUPPORTER_MOTIONS.find(option => option.id === extras.motion)?.label ?? 'Shimmer'} motion` : null,
    !starterTried && styleTried ? (extras.backdrop ? `${styleLabel} header${extras.intensity !== base.intensity ? ` ${extras.intensity}%` : ''}` : 'Header style off') : null,
  ].filter(Boolean)
  const tryingName = `Trying ${tried.length ? tried.join(' · ') : 'a look'}`

  // The banner is the sample (A, 1 Dec): the wallpaper being tried behind it, and
  // at its right the small panel in the look being tried, with Replay a spike
  // and what it shows; the Trying line under the banner.
  const nowName = starterName(look) ?? SUPPORTER_FINISH_OPTIONS.find(option => option.id === finish)?.label ?? 'Default paint'
  const stageArt = wornWallpaper ? <div role="img" aria-label={`Preview of your Pulse panel over the ${wornWallpaper.name} wallpaper, its cards shaded at least ${wallpaper.scrim}%`}>
    <WallpaperCanvas className="pulse-supporter-stage-wallpaper" recipe={wornWallpaper} paint={finish ?? 'none'} seed={wallpaper.seed} onPaint={onSamplePaint} play={wornWallpaper.moving && !wallpaper.still ? samplePlays : undefined} />
  </div> : null
  const stagePanel = <div ref={setSampleStage} className="pulse-supporter-sample-stage" data-supporter-sample data-frost={wallpaper.frost ?? 'adapt'}>
    <SupporterLookPreview
      finish={finish}
      paint={preview.paint}
      tenure={tenure}
      banner={preview.banner}
      name={starterName(look)}
      shown={shown}
      now={<span className="pulse-supporter-stage-now">Showing {wornWallpaper ? <><b>{wornWallpaper.name}</b> · </> : null}{nowName}</span>}
    />
    <NoSavedEmotes recipe={wornWallpaper} line />
  </div>
  const stage: CardStage = {
    art: stageArt,
    panel: stagePanel,
    wallpaper: wornWallpaper?.key,
    style: { '--pulse-scrim': wallpaper.scrim / 100 } as CSSProperties,
    cta: locked && tryOnly ? <button type="button" className="pulse-journey-primary" onClick={tryLooks}>{TRY_THE_LOOKS}</button> : undefined,
  }
  const tryingLine = <>
    {trying ? <div className="pulse-supporter-trying" role="status">
      {/* Cut with an ellipsis; the full text stays in the DOM for the status and in the title. */}
      <span className="pulse-supporter-trying-text"><b title={tryingName}>{tryingName}</b><span>{TRYING_HERE_ONLY}</span></span>
      <button type="button" className="pulse-secondary-btn pulse-supporter-trying-reset" disabled={busy} onClick={reset}>Reset</button>
    </div> : null}
  </>

  return <>
    {card ? card(stage) : <section className="pulse-supporter-card" aria-label="Sample" data-supporter-card="offer" data-supporter-wallpaper={stage.wallpaper} style={stage.style}>
      {stageArt ? <div className="pulse-supporter-stage-art">{stageArt}</div> : null}
      <div className="pulse-supporter-card-body" />
      <div className="pulse-supporter-stage-panel">{stagePanel}</div>
    </section>}
    {tryingLine}
    {/* Looks (S1, 29 Nov): the library under the banner, its tabs a segmented control on the right. */}
    <PulseSectionCard className="pulse-supporter-studio">
      <div className="pulse-supporter-library-head" ref={libraryHead}>
        <h3 className="pulse-supporter-library-title">Looks</h3>
        <span className="pulse-supporter-library-count">{WALLPAPER_COUNT}</span>
        {locked
          ? <p className="pulse-supporter-lock-note"><SupporterLock />{tryOnly ? 'Supporter looks. Click any to try it here.' : 'Try any look. Choose one now and it applies when you support.'}</p>
          : allowed ? <p className="pulse-supporter-library-note">Try looks in the preview. Equip look saves them.</p> : null}
        <div className="pulse-supporter-tabs" role="tablist" aria-label="Library">
          {LIBRARY_TABS.map((item, index) => <button
            key={item.id}
            ref={element => { tabButtons.current[index] = element }}
            type="button"
            role="tab"
            id={`${tabIds}-tab-${item.id}`}
            aria-controls={`${tabIds}-panel-${item.id}`}
            aria-selected={tab === item.id}
            tabIndex={tab === item.id ? 0 : -1}
            className="pulse-supporter-tab"
            onClick={() => setTab(item.id)}
            onKeyDown={event => tabKey(index, event)}
          >{item.label}</button>)}
        </div>
      </div>
      <div ref={studio} className="pulse-supporter-look" data-preview-finish={finish ?? 'default'}>
        <div role="tabpanel" id={`${tabIds}-panel-wallpaper`} aria-labelledby={`${tabIds}-tab-wallpaper`} hidden={tab !== 'wallpaper'}>
          <SupporterWallpaperLibrary
            value={wallpaper}
            finish={finish}
            paintIsWallpapers={paintFromPick !== undefined && paintFromPick === finish}
            follows={follows}
            locked={locked}
            disabled={busy || unknown}
            onChange={chooseWallpaper}
            onPaint={selectWallpaperPaint}
            onPlaySample={playSample}
          />
        </div>
        <div role="tabpanel" id={`${tabIds}-panel-look`} aria-labelledby={`${tabIds}-tab-look`} hidden={tab !== 'look'} className="pulse-supporter-look-pane">
          <fieldset className="pulse-supporter-look-set" disabled={busy || unknown}>
            <legend className="pulse-visually-hidden">Looks</legend>
            <div className="pulse-supporter-look-tiles" data-supporter-tiles="looks">
              {STARTER_LOOKS.map(option => <LookTile key={option.name} name={option.name} look={option.look} current={look} title={title} locked={locked} onChoose={chooseLook} />)}
              {saved.looks.map(item => <span key={lookName(item)} className="pulse-supporter-saved-look">
                <LookTile name={lookName(item)} look={item} current={look} title={title} locked={locked} onChoose={chooseLook} />
                <button type="button" className="pulse-supporter-look-remove" aria-label={`Remove ${lookName(item)} from your looks`} onClick={() => void removeLook(item)}>×</button>
              </span>)}
              {canSave && !shelfFull ? <SupporterActionButton type="button" className="pulse-supporter-save-look" onClick={() => void saveLook()}>Save look</SupporterActionButton> : null}
            </div>
            {canSave && shelfFull ? <p className="pulse-supporter-detail">You can keep {MAX_SAVED_LOOKS} looks. Remove one to save this one.</p> : null}
          </fieldset>
          <fieldset className="pulse-supporter-look-row pulse-supporter-seg-row" disabled={busy || unknown} aria-describedby={`${tabIds}-paint-hint`}>
            <legend>Paint{lock}</legend>
            <span className="pulse-supporter-row-hint" id={`${tabIds}-paint-hint`}>The colour across the header</span>
            <div className="pulse-supporter-tiles pulse-supporter-seg" data-supporter-tiles="row">
              <label className="pulse-supporter-tile" title="Your free theme">
                <input type="radio" name="supporter-finish" value="finish-default" checked={finish === null} onChange={() => selectFinish(null)} />
                <small>Default</small>
                {chip(null)}
              </label>
              {SUPPORTER_FINISH_OPTIONS.map(option => <label key={option.id} className="pulse-supporter-tile" title={option.description}>
                <input
                  type="radio"
                  name="supporter-finish"
                  value={`finish-${option.id}`}
                  checked={finish === option.id}
                  onChange={() => selectFinish(option.id)}
                />
                <small>{option.label}</small>
                {chip(option.id)}
              </label>)}
            </div>
          </fieldset>
          <SupporterMotionField motion={extras.motion} finish={finish} disabled={busy || unknown} locked={locked} onChoose={motion => setExtras({ ...extras, motion })} />
          <PaintFollowsRow follows={follows} disabled={busy || unknown} onChange={setFollows} />
        </div>
        <div role="tabpanel" id={`${tabIds}-panel-style`} aria-labelledby={`${tabIds}-tab-style`} hidden={tab !== 'style'}>
          <fieldset className="pulse-supporter-look-row pulse-supporter-style-set" disabled={busy || unknown} data-supporter-perks={unknown ? 'pending' : allowed ? 'on' : 'locked'}>
            <legend className="pulse-visually-hidden">Style</legend>
            <div className="pulse-supporter-backdrop">
              <div className="pulse-supporter-style-tiles">
                {STYLE_CHOICES.map(option => <label key={option.value} className="pulse-supporter-style-tile" title={STYLE_HINTS[option.value]}>
                  <input
                    type="radio"
                    name="supporter-style"
                    value={`style-${option.value}`}
                    aria-label={option.value === 'off' ? 'Style off' : `${option.label} style`}
                    checked={styleValue === option.value}
                    onChange={() => chooseStyle(option.value)}
                  />
                  {/* A still picture of the style, drawn by the panel's own backdrop. */}
                  <span className="pulse-supporter-style-demo pulse-personal-panel" aria-hidden="true">
                    {option.value === 'off' ? null : <PulseBannerBackdrop value={{ ...banner.value, mode: option.value, intensity: 70 }} finish={finish} perks paused />}
                  </span>
                  <small>{option.label}</small>
                  <span className="pulse-supporter-style-hint">{STYLE_HINTS[option.value]}</span>
                  {option.value === 'off' ? null : lock}
                </label>)}
              </div>
              {/* Afterglow's strength follows Intensity too, so every style keeps it. */}
              {extras.backdrop ? <PillRange className="pulse-supporter-intensity" label="Intensity" min={10} max={70} step={5} value={extras.intensity} onChange={intensity => setExtras({ ...extras, intensity })} /> : null}
            </div>
          </fieldset>
        </div>
      </div>
      {banner.loadError ? <PulseBannerLoadError onRetry={() => void banner.reload()} /> : null}
      {action ? <div className="pulse-account-link-actions">{action}</div> : null}
      {tryOnly && savedEarlier ? <p className="pulse-supporter-detail" data-supporter-finish-intent={intent ?? 'none'}>
        Saved earlier: {savedEarlier.label}, until {savedEarlier.date}.{' '}
        <SupporterActionButton aria-busy={intentBusy || undefined} className="pulse-supporter-remove-intent" type="button" disabled={intentBusy} onClick={() => void chooseForLater(null)}>Remove</SupporterActionButton>
      </p> : null}
      {!allowed && !unknown && !tryOnly ? <p className="pulse-supporter-detail" data-supporter-finish-intent={intent ?? 'none'}>
        {intentLabel
          ? `${intentLabel} is applied automatically when your Supporter membership is confirmed. We keep this choice for 7 days.`
          : 'Preview is free. Choose a look now and it applies when your Supporter membership starts. We keep this choice for 7 days.'}
      </p> : null}
      <p className="pulse-supporter-detail pulse-supporter-save-status" role="status">{notice}</p>
    </PulseSectionCard>
  </>
}

/** The sample's cards: the frosted islands over its wallpaper, the header card among them as on the panel (its .pulse-personal-banner). */
const SAMPLE_ISLANDS = '.pulse-supporter-sample, .pulse-settings-preview-frame .pulse-section-card'
const linear = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const brightness = (d: Uint8ClampedArray, i: number) => 0.2126 * linear(d[i]!) + 0.7152 * linear(d[i + 1]!) + 0.0722 * linear(d[i + 2]!)

/**
 * The Settings sample's frost, worked out as the panel's (panelFrost.ts): the
 * wallpaper read at one sixth of its size; Steady gives every card the shade
 * its brightest part needs (the chart's floor 60%), Adapts gives each card the
 * shade the picture right behind it needs (floor 42%, 60% for the chart).
 * Shade (`scrim`, percent) is the floor under both. A picture that can't be
 * read takes 74%, as on the panel.
 */
export function useSampleFrost(stage: HTMLElement | null, canvas: HTMLCanvasElement | null, painted: number, mode: PulseWallpaperFrost, scrim: number) {
  useEffect(() => {
    if (!stage || !canvas || !canvas.isConnected || painted === 0) return
    const least = scrim / 100
    const w = Math.max(1, Math.round(canvas.clientWidth / 6))
    const h = Math.max(1, Math.round(canvas.clientHeight / 6))
    let data: Uint8ClampedArray | null = null
    try {
      const small = document.createElement('canvas')
      small.width = w
      small.height = h
      const ctx = small.getContext('2d', { willReadFrequently: true })
      if (ctx) { ctx.drawImage(canvas, 0, 0, w, h); data = ctx.getImageData(0, 0, w, h).data }
    } catch { data = null }
    // The brightest cell in the grid's columns x0..x1 and rows y0..y1.
    const brightest = (d: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number) => {
      let best = -1
      let at = 0
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const v = brightness(d, (y * w + x) * 4)
        if (v > best) { best = v; at = (y * w + x) * 4 }
      }
      return [d[at]!, d[at + 1]!, d[at + 2]!]
    }
    const hi = data ? brightest(data, 0, 0, w - 1, h - 1) : null
    const steady = Math.max(least, hi ? frostAlpha(hi) : 0.74)
    const steadyChart = Math.max(least, hi ? frostAlpha(hi, 0.6) : 0.74)
    const cards = () => [...stage.querySelectorAll<HTMLElement>(SAMPLE_ISLANDS)]
    const frost = () => {
      const box = canvas.getBoundingClientRect()
      for (const card of cards()) {
        const chart = card.classList.contains('pulse-chart-island')
        let shade = chart ? steadyChart : steady
        if (mode === 'adapt' && data && box.width && box.height) {
          const rect = card.getBoundingClientRect()
          const sx = w / box.width
          const sy = h / box.height
          const x0 = Math.max(0, Math.floor((rect.left - box.left) * sx))
          const x1 = Math.min(w - 1, Math.ceil((rect.right - box.left) * sx))
          const y0 = Math.max(0, Math.floor((rect.top - box.top) * sy))
          const y1 = Math.min(h - 1, Math.ceil((rect.bottom - box.top) * sy))
          if (x0 <= x1 && y0 <= y1) shade = frostAlpha(brightest(data, x0, y0, x1, y1), Math.max(least, chart ? 0.6 : 0.42))
        }
        card.style.setProperty('--pulse-frost', String(shade))
      }
    }
    frost()
    // The sample's cards arrive after it loads and change size with it; their shade follows.
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(frost)
    resize?.observe(stage)
    return () => {
      resize?.disconnect()
      for (const card of cards()) card.style.removeProperty('--pulse-frost')
    }
  }, [stage, canvas, painted, mode, scrim])
}

/**
 * One look on the shelf, as a tile: the panel title in the look's paint over
 * its edge, then its name, with a lock on a Supporter look while Supporter is
 * not yours. Choosing it loads it into the draft.
 */
function LookTile({ name, look, current, title, locked, onChoose }: { name: string; look: SupporterLook; current: SupporterLook; title: string; locked: boolean; onChoose: (look: SupporterLook) => void }) {
  return <label className="pulse-supporter-look-tile" style={look.finish ? finishVars(look.finish) as CSSProperties : undefined}>
    <input type="radio" name="supporter-look" value={`look-${name}`} checked={sameLook(look, current)} onChange={() => onChoose(look)} />
    <span className="pulse-supporter-look-tile-head" aria-hidden="true">
      {look.finish ? <b className="pulse-paint" data-finish={look.finish} data-text={title}>{title}</b> : <b>{title}</b>}
    </span>
    <small>{name}</small>
    {locked && supporterOnly(look) ? <SupporterLock /> : null}
  </label>
}
