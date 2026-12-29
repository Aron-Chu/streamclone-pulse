import { t, uiLanguage } from '../ui/uiText.ts'
import { canTryLooks } from '../shared/supporterLooksTrial.ts'
import { useLooksTrial } from './useLooksTrial.ts'
import { SupporterActionButton } from './SupporterActionButton.tsx'
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { FINISH_INTENT_TTL_MS, supporterPerksAllowed, type SupporterEntitlement, type SupporterCosmetics } from '../shared/supporterAccount.ts'
import { DEFAULT_PULSE_WALLPAPER, getSupporterEarlyLook, setPulseWallpaper, setSupporterEarlyFinish, setSupporterLookExtras, type PulseWallpaperFrost, type PulseWallpaperPreference } from '../shared/storage.ts'
import { SUPPORTER_EARLY_FINISH_KEY, earlyLookOf, supporterEarlyAccess, type EarlyLook } from '../shared/supporterEarlyAccess.ts'
import { PICK_YOUR_LOOK } from '../ui/supporterOffer.ts'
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
  sameWallpaper,
  SUPPORTER_MOTIONS,
  type SupporterLook,
  type SupporterLookExtras,
  type SupporterMotion,
} from '../shared/supporterLook.ts'
import type { SupporterPaintStyle, SupporterTenure } from '../shared/supporterPaint.ts'
import { useReducedMotion } from '../ui/motion/useReducedMotion.ts'
import { finishVars } from '../supporter/kit.ts'
import { PulseSectionCard } from '../ui/PulseSectionCard.tsx'
import { SUPPORTER_FINISH_OPTIONS } from '../ui/supporterFinish.ts'
import { PulseBannerLoadError, usePulseBanner } from '../ui/PulseBanner.tsx'
import { usePulseWallpaper } from '../ui/PulseWallpaper.tsx'
import type { CardStage } from './SupporterCard.tsx'
import { SupporterLock } from './SupporterCardTag.tsx'
import { SupporterLookPreview } from './SupporterLookPreview.tsx'
import { SupporterMotionField, useSavedLooks, useSupporterPaintStyle } from './SupporterPaintStyleFields.tsx'
import { SupporterIslandsField, TransparencyNote } from './SupporterIslandsField.tsx'
import { NoSavedEmotes, PaintFollowsRow, SupporterWallpaperLibrary, wallpaperCount, WallpaperCanvas, usePaintFollows, wallpaperRecipe } from './SupporterWallpaperField.tsx'
import { PillRange } from './PillRange.tsx'

/** The Trying line's second line (A1, 30 Nov), word for word from the board. */
export const TRYING_HERE_ONLY = "Only here. Your Twitch panel doesn't change."

type Finish = SupporterCosmetics['finish']
/**
 * Where anyone who isn't a Supporter starts, and what Reset brings back (A,
 * 1 Dec): the board's banner, Swirling stars behind the sample in Glass, the
 * Paint it looks best in, with Afterglow (Emote rain's drawn faces went on 8 Dec).
 */
const START_LOOK: SupporterLook = { ...SAMPLE_LOOK, finish: 'glass', style: 'afterglow' }
const START_EXTRAS: SupporterLookExtras = { motion: START_LOOK.motion, backdrop: START_LOOK.backdrop, intensity: START_LOOK.intensity, style: START_LOOK.style }
// The banner's wallpaper, its cards shaded 78% as on the board (A, 1 Dec).
const START_WALLPAPER: PulseWallpaperPreference = { ...DEFAULT_PULSE_WALLPAPER, key: 'swirl', scrim: 78 }
/** The banner's one button while Supporter isn't on sale (A, 1 Dec). */
export const TRY_THE_LOOKS = 'Try the looks'
/** A look that needs Supporter: any paint, backdrop or wallpaper. Quiet, the free theme with none, does not. */
const supporterOnly = (look: SupporterLook) => look.finish !== null || look.backdrop || Boolean(look.wallpaper?.key)
/** The early-access paint as saved in this profile, followed as it changes; undefined until read, or while `enabled` is false. */
function useEarlyLook(enabled: boolean): EarlyLook | undefined {
  const [value, setValue] = useState<EarlyLook>()
  useEffect(() => {
    if (!enabled) { setValue(undefined); return }
    let live = true
    let changed = false
    // A read that fails is treated as nothing equipped yet, so the controls never stay paused.
    void getSupporterEarlyLook().then(look => { if (live && !changed) setValue(look) }, () => { if (live && !changed) setValue({ finish: null, equipped: false }) })
    const storage = globalThis.chrome?.storage?.onChanged
    const listener = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'sync' || !(SUPPORTER_EARLY_FINISH_KEY in items)) return
      changed = true
      const next = items[SUPPORTER_EARLY_FINISH_KEY]
      setValue(earlyLookOf({ [SUPPORTER_EARLY_FINISH_KEY]: next.newValue }))
    }
    storage?.addListener(listener)
    return () => { live = false; storage?.removeListener(listener) }
  }, [enabled])
  return enabled ? value : undefined
}

/**
 * The "Your look" studio, in one column (A, 1 Dec): the banner is the
 * sample. The wallpaper being tried fills the Supporter banner and the small
 * panel at its right wears the paint and motion being tried. Nothing saves until the look is
 * equipped. Anyone who isn't a Supporter starts on the board's look
 * (START_LOOK). Under it Looks is one page, no tabs (wallpaper rehaul, 11 Dec):
 * Your looks (tiles, each drawing its own wallpaper in its paint, which also
 * picks the Paint since the Paint row went on 10 Dec), Wallpaper (six
 * families, then their styles), Motion (Still, Calm or Lively, for the title
 * and a wallpaper that moves), Islands (Solid or Glass, saved at once as in
 * Settings › Panel, with Card darkness over a wallpaper), Header light for members and Paint follows the wallpaper.
 * While Supporter is not yours, each Supporter look wears a lock; the lock is a
 * mark, not a wall, and any look still tries on click. A look holds its
 * wallpaper (call 7 ★B): choosing one tries both, Save look keeps both, and a
 * look saved before then keeps the wallpaper being tried. The wallpaper is not
 * part of a choice made before Supporter starts, and Equip look keeps it with
 * the rest. Looks offers ready-made starters and, for Supporters, up to four
 * saved looks. The crest is earned, shown under every paint and
 * never chosen. The preview draws with the overlay's own paint and crest.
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
 * While a non-Supporter tries a wallpaper, look or motion, one Trying line sits under the
 * banner (A1, 30 Nov): what is being tried, "Only here. Your Twitch panel
 * doesn't change.", and Reset, which puts all three back. Nothing here reaches
 * the Twitch panel: the hour-long try-on there is gone. Supporters never see
 * the line: Equip look keeps what they try.
 *
 * During early access (supporterEarlyAccess.ts) everyone equips as a Supporter
 * does, except that the paint is saved in this profile instead of on the
 * server. A first visit starts on the board's look, ready to equip.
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
  const member = supporterPerksAllowed(entitlement)
  // Early access (supporterEarlyAccess.ts): anyone else equips too. The paint
  // is kept in this profile, never sent to the server, and an open checkout ends it.
  const earlyPreview = !onSale && supporterEarlyAccess(entitlement)
  const trial = useLooksTrial(!earlyPreview && !onSale && canTryLooks(entitlement))
  const trialActive = !!trial.until && trial.until > Date.now()
  const earlyOn = earlyPreview || trialActive
  const earlyLook = useEarlyLook(earlyOn)
  const early = earlyOn && earlyLook !== undefined
  const allowed = member || early
  const entitlementState = entitlement?.state
  const entitlementStatus = entitlement?.state === 'ready' ? entitlement.status : undefined
  const cosmetics: SupporterCosmetics | undefined = early
    ? { enabled: earlyLook.finish !== null, finish: earlyLook.finish ?? 'glass' }
    : entitlement?.state === 'ready' ? entitlement.cosmetics : undefined
  // A first early-access visit starts on the board's look, ready to equip (supporter-lightbar §4, 9 Dec).
  const earlyFresh = early && !earlyLook.equipped
  // Loading, or a background read that could not confirm the last status: the
  // controls pause rather than switching to the pre-purchase mode, and the
  // user's selection is kept. Early access waits for its saved paint too.
  const unknown = entitlement === null || (earlyOn && earlyLook === undefined)
  // Settings re-read membership by themselves now (after a purchase, a save or
  // a signal), so only a change to access or the applied finish may replace an
  // unsaved selection; a refreshed date, a support count or a brief unknown
  // read must not.
  const appliedKey = unknown ? null : JSON.stringify([entitlementState, entitlementStatus, allowed, early, earlyFresh, cosmetics?.enabled ?? null, cosmetics?.finish ?? null])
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
    if (!(firstAnswer && chosenWhileChecking.current)) setFinish(allowed && !earlyFresh ? activeFinish : START_LOOK.finish)
    setExtrasDraft(earlyFresh ? START_EXTRAS : null)
    setWallpaperDraft(earlyFresh ? START_WALLPAPER : null)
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
  const extrasChanged = !sameExtras(extras, base)
  // Until membership is known no wallpaper is presumed: a Supporter's own comes from storage.
  const wallpaperBase = allowed ? storedWallpaper : unknown ? DEFAULT_PULSE_WALLPAPER : START_WALLPAPER
  const wallpaper = wallpaperDraft ?? wallpaperBase
  const wallpaperChanged = !sameWallpaper(wallpaper, wallpaperBase)
  // The look being tried holds its wallpaper (call 7 ★B, 11 Dec).
  const look: SupporterLook = { finish, ...extras, wallpaper }
  const wornWallpaper = wallpaperRecipe(wallpaper.key)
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
  const wallpaperBaseKey = `${wallpaperBase.key ?? ''}|${wallpaperBase.seed}|${wallpaperBase.scrim}|${wallpaperBase.frost ?? ''}|${wallpaperBase.still ? 'still' : ''}|${wallpaperBase.winter ? 'winter' : ''}`
  useEffect(() => {
    setWallpaperDraft(draft => draft && sameWallpaper(draft, wallpaperBase) ? null : draft)
  }, [wallpaperBaseKey])

  // The sample's cards frost over its wallpaper as the panel's do (panelFrost.ts): Card darkness is the floor; a Steady saved earlier still holds.
  const [sampleStage, setSampleStage] = useState<HTMLDivElement | null>(null)
  const [samplePaint, setSamplePaint] = useState<{ canvas: HTMLCanvasElement | null; count: number }>({ canvas: null, count: 0 })
  const onSamplePaint = useCallback((canvas: HTMLCanvasElement) => setSamplePaint(last => ({ canvas, count: last.count + 1 })), [])
  useSampleFrost(sampleStage, samplePaint.canvas, samplePaint.count, wallpaper.frost ?? 'adapt', wallpaper.scrim)
  // Play sample: the stage's Moving wallpaper plays its sample pace again.
  const [samplePlays, setSamplePlays] = useState(0)
  const playSample = useCallback(() => setSamplePlays(count => count + 1), [])
  // Hold to see glass (call 4 ★B): the sample's islands show glass while it is held.
  const [peekGlass, setPeekGlass] = useState(false)

  const studio = useRef<HTMLDivElement>(null)
  const equipButton = useRef<HTMLButtonElement>(null)
  const revertButton = useRef<HTMLButtonElement>(null)
  const focusLookAfterSave = useRef(false)
  /** The look tile to land on: the one being tried, else the first. */
  const lookInput = () => studio.current?.querySelector<HTMLInputElement>('input[name="supporter-look"]:checked')
    ?? studio.current?.querySelector<HTMLInputElement>('input[name="supporter-look"]')
  // The Equip and Revert buttons leave once the draft is saved or dropped:
  // focus moves to the look now worn (or the first look) instead of the page.
  useEffect(() => {
    if (!busy && !dirty && focusLookAfterSave.current) {
      focusLookAfterSave.current = false
      lookInput()?.focus()
    }
  }, [busy, dirty])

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
    const { finish: nextFinish, wallpaper: nextWallpaper, ...nextExtras } = next
    selectFinish(nextFinish)
    // An older saved look names no style: it keeps the style the backdrop has now.
    const kept = nextExtras.backdrop && !nextExtras.style && extras.backdrop ? extras.style : undefined
    setExtras(kept ? { ...nextExtras, style: kept } : nextExtras)
    // A look holds its wallpaper (call 7 ★B); one saved before then keeps the wallpaper being tried.
    if (nextWallpaper) chooseWallpaper(nextWallpaper)
  }
  /**
   * Motion (call 5 ★B): the title's motion, and for a wallpaper that moves its
   * own still frame with Still, or following chat with Calm or Lively.
   */
  function chooseMotion(motion: SupporterMotion) {
    setExtras({ ...extras, motion })
    if (!wornWallpaper?.moving) return
    const { still: _still, ...moving } = wallpaper
    chooseWallpaper(motion === 'still' ? { ...moving, still: true } : moving)
  }
  /** Card darkness (call 3 ★B): the wallpaper's card shade, tried with the rest. */
  function chooseShade(scrim: number) {
    chooseWallpaper({ ...wallpaper, scrim })
  }
  /** Let them adapt: drops a Steady saved before Islands was one row. */
  function adaptIslands() {
    const { frost: _frost, ...adapting } = wallpaper
    chooseWallpaper(adapting)
  }
  function chooseWallpaper(next: PulseWallpaperPreference) {
    if (unknown) return
    setWallpaperDraft(next)
    setNotice('')
  }
  async function equip() {
    if (!allowed || pending.current || !dirty || !banner.ready || (early && !earlyPreview && (!trial.until || Date.now() >= trial.until))) return
    const current = generation.current
    // Early access saves the paint in this profile only; its first equip records even Default paint.
    const finishChanged = finish !== appliedFinish || earlyFresh
    const cosmetics: SupporterCosmetics = { enabled: finish !== null, finish: finish ?? 'glass' }
    let finishSaved = !finishChanged
    pending.current = true
    setBusy(true)
    setNotice('')
    try {
      if (finishChanged && early) {
        savedCosmetics.current = cosmetics
        await setSupporterEarlyFinish(finish)
        if (current !== generation.current) return
        finishSaved = true
        setAppliedFinish(finish)
      } else if (finishChanged) {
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
      // A starter in its own wallpaper is named alone.
      setNotice(`${t('Equipped')}: ${lookName(look)}${wornWallpaper && !starterName(look) ? ` · ${wornWallpaper.name} wallpaper` : ''}.`)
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
  /** Try the looks (A, 1 Dec): Looks comes to the top and its look tiles take focus. */
  const libraryHead = useRef<HTMLDivElement>(null)
  function tryLooks() {
    libraryHead.current?.scrollIntoView({ block: 'start' })
    lookInput()?.focus({ preventScroll: true })
  }
  /** Reset (the Trying line): wallpaper, look and header style back to the start. */
  function reset() {
    setFinish(startFinish)
    setPaintFromPick(undefined)
    setExtrasDraft(null)
    setWallpaperDraft(null)
    setNotice('')
    // The line leaves with its button: focus goes to the look tiles.
    lookInput()?.focus()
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
      setNotice(`Saved ${lookLabel(look)} to your looks.`)
    } catch {
      setNotice("Could not save that look. Try again.")
    }
  }
  async function removeLook(item: SupporterLook) {
    const name = lookLabel(item)
    try {
      await saved.write(saved.looks.filter(existing => !sameLook(existing, item)))
      setNotice(`Removed ${name} from your looks.`)
      studio.current?.querySelector<HTMLInputElement>('input[name="supporter-look"]')?.focus()
    } catch {
      setNotice("Could not remove that look. Try again.")
    }
  }

  /** A Supporter's look chips, on the Look tiles: the look in use, and the one being tried. */
  const equippedLook: SupporterLook = { finish: appliedFinish, ...base, wallpaper: wallpaperBase }
  const chip = (tile: SupporterLook) => !allowed ? null
    : sameLook(tile, equippedLook) ? <span data-chip="equipped"> · {t('Equipped')}</span>
    : sameLook(tile, look) ? <span className="pulse-supporter-tile-chip" data-chip="previewing">{t('Previewing')}</span>
    : null
  // A look in use that no tile shows is named under the tiles instead (Aron, 10 Dec).
  const equippedOffTiles = allowed && !unknown && ![...STARTER_LOOKS.map(option => option.look), ...saved.looks].some(tile => sameLook(tile, equippedLook))
  // The preview draws exactly what equipping would store.
  const preview = lookStorage(extras, paint.style, banner.value)
  // The preview wears a Supporter's own look, the sample, or a look being tried; unlabelled while membership is unknown.
  const shown = unknown ? undefined : allowed ? (dirty ? 'trying' : 'own') : sameLook(look, START_LOOK) && !wallpaperChanged ? 'sample' : 'trying'

  let action: ReactNode = null
  if (unknown) {
    action = <span className="pulse-supporter-detail">{t(unavailable ? 'Supporter status unavailable' : 'Checking Supporter status…')}</span>
  } else if (allowed) {
    action = dirty || busy ? <>
      <SupporterActionButton ref={equipButton} type="button" disabled={busy || !banner.ready} aria-busy={busy} onClick={() => void equip()}>
        {t(busy ? 'Saving...' : 'Equip look')}
      </SupporterActionButton>
      <SupporterActionButton ref={revertButton} type="button" disabled={busy} onClick={revert}>{t('Revert')}</SupporterActionButton>
    </> : null
  } else if (!tryOnly) {
    const chosen = finish !== null && finish === intent && !extrasChanged
    // The banner's start look needs no choice (A, 1 Dec): the offer waits for a paint or look tried.
    const offer = finish !== null && !chosen && (finish !== startFinish || extrasChanged)
    action = offer || intent ? <>
      {offer ? <SupporterActionButton type="button" disabled={intentBusy} aria-busy={intentBusy} onClick={() => void chooseForLater(finish)}>
        {intentBusy ? 'Saving...' : 'Use this look when Supporter starts'}
      </SupporterActionButton> : null}
      {intent ? <SupporterActionButton aria-busy={intentBusy || undefined} type="button" disabled={intentBusy} onClick={() => void chooseForLater(null)}>{t('Clear choice')}</SupporterActionButton> : null}
    </> : null
  }

  const locked = !allowed && !unknown
  const title = banner.value.title || 'StreamPulse'
  // Each look tile draws its own wallpaper in its own paint (call 7 ★B, 11 Dec); a look saved before then draws the one being tried.
  const skyOf = (tile: SupporterLook): TileSky | null => {
    const worn = tile.wallpaper ?? wallpaper
    const recipe = wallpaperRecipe(worn.key)
    return recipe ? { recipe, seed: worn.seed, winter: worn.winter === true, moving: recipe.moving && !worn.still } : null
  }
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
  // The wallpaper as picked: its still frame alone is Motion's, named there.
  const wallpaperPicked = wallpaperChanged && !sameWallpaper({ ...wallpaper, still: wallpaperBase.still }, wallpaperBase)
  // A starter in its own wallpaper is named alone; over another wallpaper, after that wallpaper.
  const starterWhole = finishTried || motionTried || wallpaperPicked ? starterName(look) : undefined
  const starterTried = starterWhole ?? (finishTried || motionTried ? starterName({ finish, ...extras }) : undefined)
  const styleLabel = LOOK_STYLES.find(option => option.value === extras.style)?.label ?? 'Afterglow'
  const tried = [
    !starterWhole && wallpaperPicked ? wornWallpaper?.name ?? 'Wallpaper off' : null,
    starterTried,
    !starterTried && finishTried ? SUPPORTER_FINISH_OPTIONS.find(option => option.id === finish)?.label ?? 'Default paint' : null,
    !starterTried && motionTried ? `${SUPPORTER_MOTIONS.find(option => option.id === extras.motion)?.label ?? 'Calm'} motion` : null,
    !starterTried && styleTried ? (extras.backdrop ? `${styleLabel} header${extras.intensity !== base.intensity ? ` ${extras.intensity}%` : ''}` : t('Header light off')) : null,
  ].filter(Boolean)
  const tryingName = `${t('Trying')} ${tried.length ? tried.join(' · ') : t('a look')}`

  // The banner is the sample (A, 1 Dec): the wallpaper being tried behind it, and
  // at its right the small panel in the look being tried (no header light since 9 Dec),
  // and what it shows; the Trying line under the banner.
  const nowName = starterName(look) ?? SUPPORTER_FINISH_OPTIONS.find(option => option.id === finish)?.label ?? 'Default paint'
  const stageArt = wornWallpaper ? <div role="img" aria-label={`Preview of your Pulse panel over the ${wornWallpaper.name} wallpaper, its islands shaded at least ${wallpaper.scrim}%`}>
    <WallpaperCanvas className="pulse-supporter-stage-wallpaper" recipe={wornWallpaper} paint={finish ?? 'none'} seed={wallpaper.seed} onPaint={onSamplePaint} play={wornWallpaper.moving && !wallpaper.still ? samplePlays : undefined} winter={wallpaper.winter === true} />
  </div> : null
  const stagePanel = <div ref={setSampleStage} className="pulse-supporter-sample-stage" data-supporter-sample data-frost={wallpaper.frost ?? 'adapt'} data-peek-glass={peekGlass ? '' : undefined}>
    <SupporterLookPreview
      finish={finish}
      paint={preview.paint}
      tenure={tenure}
      name={starterName(look)}
      shown={shown}
      now={<span className="pulse-supporter-stage-now">{t('Showing')} {wornWallpaper ? <><b>{wornWallpaper.name}</b> · </> : null}{nowName}</span>}
    />
    <NoSavedEmotes recipe={wornWallpaper} line />
  </div>
  // Preserve the preview button's identity and position when storage resolves.
  // Otherwise React can turn the focused Preview node into Start trial, so
  // the next Enter would claim a trial without an explicit choice.
  const previewButton = (primary: boolean, pick: boolean) =>
    <button key="preview" type="button" className={primary ? 'pulse-journey-primary' : 'pulse-secondary-btn'} onClick={tryLooks}>{t(pick ? PICK_YOUR_LOOK : TRY_THE_LOOKS)}</button>
  const stage: CardStage = {
    art: stageArt,
    panel: stagePanel,
    wallpaper: wornWallpaper?.key,
    style: { '--pulse-scrim': wallpaper.scrim / 100 } as CSSProperties,
    cta: early || (locked && tryOnly) ? previewButton(true, early) : undefined,
    // The card's words follow access, not the stored look's read, so the not-on-sale line never shows first.
    early: earlyPreview,
    trial: trial.until !== undefined || trial.failed ? <>
      <p role="status" className="pulse-supporter-stage-status" data-looks-trial={trial.failed ? 'error' : trialActive ? 'active' : trial.until === 0 ? 'ended' : 'available'}>
        {trial.failed ? t('Could not confirm your trial. Reopen Supporter and try again.')
          : trialActive ? <>{t('Looks trial ends')} <time dateTime={new Date(trial.until!).toISOString()}>{new Date(trial.until!).toLocaleString(uiLanguage(), { dateStyle: 'medium', timeStyle: 'short' })}</time>. {t('No renewal.')}</>
          : trial.until === 0 ? t('Your 14-day trial ended. You can still preview looks here.')
          : t('Try these looks on Twitch for 14 days in this browser. No card or automatic renewal.')}
      </p>
      <div className="pulse-account-link-actions pulse-supporter-stage-acts">
        {previewButton(trialActive || trial.until !== null, trialActive)}
        {trial.until === null && !trial.failed ? <button key="start-trial" type="button" className="pulse-journey-primary" disabled={trial.pending} onClick={() => void trial.start()}>
          {t(trial.pending ? 'Starting…' : 'Start 14-day trial')}
        </button> : null}
      </div>
    </> : undefined,
  }
  const tryingLine = <>
    {trying ? <div className="pulse-supporter-trying" role="status">
      {/* Cut with an ellipsis; the full text stays in the DOM for the status and in the title. */}
      <span className="pulse-supporter-trying-text"><b title={tryingName}>{tryingName}</b><span>{t(TRYING_HERE_ONLY)}</span></span>
      <button type="button" className="pulse-secondary-btn pulse-supporter-trying-reset" disabled={busy} onClick={reset}>{t('Reset')}</button>
    </div> : null}
  </>

  return <>
    {card ? card(stage) : <section className="pulse-supporter-card" aria-label={t('Sample')} data-supporter-card="offer" data-supporter-wallpaper={stage.wallpaper} style={stage.style}>
      {stageArt ? <div className="pulse-supporter-stage-art">{stageArt}</div> : null}
      <div className="pulse-supporter-card-body" />
      <div className="pulse-supporter-stage-panel">{stagePanel}</div>
    </section>}
    {tryingLine}
    {/* Looks: one page under the banner, no tabs (wallpaper rehaul, 11 Dec). */}
    <PulseSectionCard className="pulse-supporter-studio">
      <div className="pulse-supporter-library-head" ref={libraryHead}>
        <h3 className="pulse-supporter-library-title">{t('Looks')}</h3>
        <span className="pulse-supporter-library-count">{wallpaperCount()}</span>
        {locked
          ? <p className="pulse-supporter-lock-note"><SupporterLock />{tryOnly ? t('Supporter looks. Click any to try it here.') : 'Try any look. Choose one now and it applies when you support.'}</p>
          : allowed ? <p className="pulse-supporter-library-note">{t('Try looks in the preview. Equip look saves them.')}</p> : null}
      </div>
      <TransparencyNote />
      <div ref={studio} className="pulse-supporter-look" data-preview-finish={finish ?? 'default'}>
        <fieldset className="pulse-supporter-look-set" disabled={busy || unknown} data-supporter-perks={unknown ? 'pending' : allowed ? 'on' : 'locked'}>
          <legend className="pulse-supporter-look-label">{t('Your looks')}</legend>
          <div className="pulse-supporter-look-tiles" data-supporter-tiles="looks">
            {STARTER_LOOKS.map(option => <LookTile key={option.name} name={option.name} look={option.look} current={look} title={title} locked={locked} sky={skyOf(option.look)} chip={chip(option.look)} onChoose={chooseLook} />)}
            {saved.looks.map((item, index) => <span key={`${index}-${lookLabel(item)}`} className="pulse-supporter-saved-look">
              <LookTile name={lookLabel(item)} look={item} current={look} title={title} locked={locked} sky={skyOf(item)} chip={chip(item)} onChoose={chooseLook} />
              <button type="button" className="pulse-supporter-look-remove" aria-label={`Remove ${lookLabel(item)} from your looks`} onClick={() => void removeLook(item)}>×</button>
            </span>)}
            {canSave && !shelfFull ? <SupporterActionButton type="button" className="pulse-supporter-save-look" onClick={() => void saveLook()}>{t('Save look')}</SupporterActionButton> : null}
          </div>
          {equippedOffTiles ? <p className="pulse-supporter-detail" data-supporter-equipped-look="">{t('Equipped')}: {lookLabel(equippedLook)}.</p> : null}
          {canSave && shelfFull ? <p className="pulse-supporter-detail">{t('You can keep {count} looks. Remove one to save this one.').replace('{count}', String(MAX_SAVED_LOOKS))}</p> : null}
        </fieldset>
        <fieldset className="pulse-supporter-look-group">
          <legend className="pulse-supporter-look-label">{t('Wallpaper')}</legend>
          <SupporterWallpaperLibrary
            value={wallpaper}
            finish={finish}
            paintIsWallpapers={paintFromPick !== undefined && paintFromPick === finish}
            follows={follows}
            locked={locked}
            disabled={busy || unknown}
            onChange={chooseWallpaper}
            onPaint={selectWallpaperPaint}
            preview={<WallpaperLivePreview
              recipe={wornWallpaper}
              wallpaper={wallpaper}
              finish={finish}
              paint={preview.paint}
              tenure={tenure}
              name={starterName(look)}
              shown={shown}
              plays={samplePlays}
              peekGlass={peekGlass}
              onSpike={playSample}
            />}
          />
        </fieldset>
        <SupporterMotionField motion={extras.motion} finish={finish} moving={wornWallpaper?.moving ? wornWallpaper : null} wallpaperStill={wallpaper.still === true} disabled={busy || unknown} locked={locked} onChoose={chooseMotion} onPlaySample={playSample} />
        <SupporterIslandsField wallpaper={wallpaper} worn={wornWallpaper !== null} disabled={busy || unknown} onShade={chooseShade} onAdapt={adaptIslands} onPeek={setPeekGlass} />
        {member ? <fieldset className="pulse-supporter-backdrop" disabled={busy || unknown}>
          <label className="pulse-settings-toggle-row">
            <span className="pulse-settings-label">{t('Header light')}</span>
            <input type="checkbox" className="pulse-settings-toggle" checked={extras.backdrop} onChange={event => setExtras(event.target.checked
              ? { ...extras, backdrop: true, style: base.style ?? 'afterglow' }
              : { motion: extras.motion, backdrop: false, intensity: extras.intensity })} />
          </label>
          {extras.backdrop ? <PillRange className="pulse-supporter-intensity" label="Intensity" min={10} max={70} step={5} value={extras.intensity} onChange={intensity => setExtras({ ...extras, intensity })} /> : null}
        </fieldset> : null}
        <PaintFollowsRow follows={follows} disabled={busy || unknown} onChange={setFollows} />
      </div>
      {banner.loadError ? <PulseBannerLoadError onRetry={() => void banner.reload()} /> : null}
      {action ? <div className="pulse-account-link-actions">{action}</div> : null}
      {tryOnly && savedEarlier ? <p className="pulse-supporter-detail" data-supporter-finish-intent={intent ?? 'none'}>
        Saved earlier: {savedEarlier.label}, until {savedEarlier.date}.{' '}
        <SupporterActionButton aria-busy={intentBusy || undefined} className="pulse-supporter-remove-intent" type="button" disabled={intentBusy} onClick={() => void chooseForLater(null)}>{t('Remove')}</SupporterActionButton>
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

/** The panel's height on Twitch that the preview draws its wallpaper at, so the picture sits as it does there. */
const PREVIEW_PANEL_HEIGHT = 640

/**
 * The live preview pinned beside the wallpaper pictures (Sample ★A, 22 Dec):
 * your panel at its width on Twitch, the 32 px strip Twitch leaves open at its
 * top, then the header card and Right now, frosted as the panel's cards are,
 * over the wallpaper drawn at the panel's own size. It stays in view while
 * the pictures scroll. Chat spike plays a moving wallpaper's busy minute
 * again; Hide cards shows the picture the cards cover. On a narrow window it
 * is a strip over the pictures, and pressing the strip opens the whole of it.
 */
function WallpaperLivePreview({ recipe, wallpaper, finish, paint, tenure, name, shown, plays, peekGlass, onSpike }: {
  recipe: ReturnType<typeof wallpaperRecipe>
  wallpaper: PulseWallpaperPreference
  finish: Finish | null
  paint: SupporterPaintStyle
  tenure: SupporterTenure
  name?: string
  shown?: 'own' | 'sample' | 'trying'
  plays: number
  peekGlass: boolean
  onSpike: () => void
}) {
  const [stage, setStage] = useState<HTMLDivElement | null>(null)
  const [painted, setPainted] = useState<{ canvas: HTMLCanvasElement | null; count: number }>({ canvas: null, count: 0 })
  const onPaint = useCallback((canvas: HTMLCanvasElement) => setPainted(last => ({ canvas, count: last.count + 1 })), [])
  useSampleFrost(stage, painted.canvas, painted.count, wallpaper.frost ?? 'adapt', wallpaper.scrim)
  const [cardsHidden, setCardsHidden] = useState(false)
  const [open, setOpen] = useState(false)
  const reduced = useReducedMotion()
  const moves = recipe?.moving === true && !wallpaper.still
  const id = useId()
  return <aside className="pulse-wallpaper-aside" aria-labelledby={`${id}-title`} data-open={open ? '' : undefined}>
    <div className="pulse-wallpaper-aside-head">
      <h4 id={`${id}-title`} className="pulse-wallpaper-aside-title">{t('Live preview')}</h4>
      {moves && !reduced ? <button type="button" className="pulse-secondary-btn pulse-wallpaper-ghost pulse-wallpaper-spike" title={t('Play a busy minute of chat on this wallpaper')} onClick={onSpike}>
        <svg className="pulse-wallpaper-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M9.2 1.8 3.6 9h4.2l-1 5.2L12.4 7H8.2z" /></svg>
        {t('Chat spike')}
      </button> : null}
    </div>
    <div className="pulse-wallpaper-preview" data-supporter-wallpaper={recipe?.key} data-cards={cardsHidden ? 'hidden' : undefined}
      style={{ '--pulse-scrim': wallpaper.scrim / 100, '--pulse-preview-panel': `${PREVIEW_PANEL_HEIGHT}px` } as CSSProperties}>
      {recipe ? <WallpaperCanvas className="pulse-wallpaper-preview-art" recipe={recipe} paint={finish ?? 'none'} seed={wallpaper.seed} onPaint={onPaint} play={moves && !reduced ? plays : undefined} winter={wallpaper.winter === true} /> : null}
      <div ref={setStage} className="pulse-supporter-sample-stage pulse-wallpaper-preview-cards" data-frost={wallpaper.frost ?? 'adapt'} data-peek-glass={peekGlass ? '' : undefined}>
        <SupporterLookPreview finish={finish} paint={paint} tenure={tenure} name={name} shown={shown} />
      </div>
      {/* Narrow windows only (CSS): the strip opens the whole preview, and closes it again. */}
      <button type="button" className="pulse-wallpaper-preview-open" aria-expanded={open} onClick={() => setOpen(was => !was)}>
        <span className="pulse-visually-hidden">{open ? t('Show less of the live preview') : t('Show the whole live preview')}</span>
      </button>
    </div>
    <div className="pulse-wallpaper-aside-foot">
      <button type="button" className="pulse-secondary-btn pulse-wallpaper-ghost" aria-pressed={cardsHidden} disabled={!recipe} onClick={() => setCardsHidden(was => !was)}>
        <svg className="pulse-wallpaper-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M1.6 8s2.4-4.6 6.4-4.6S14.4 8 14.4 8s-2.4 4.6-6.4 4.6S1.6 8 1.6 8Z" /><circle cx="8" cy="8" r="1.9" /></svg>
        {t('Hide cards')}
      </button>
    </div>
  </aside>
}

type TileSky = { recipe: NonNullable<ReturnType<typeof wallpaperRecipe>>; seed: number; winter: boolean; moving: boolean }

/** A look's name on its tile: a saved look of your own leads with its wallpaper (call 7 ★B); a starter keeps its own name. */
function lookLabel(look: SupporterLook): string {
  const recipe = look.wallpaper && !starterName(look) ? wallpaperRecipe(look.wallpaper.key) : null
  return recipe ? `${recipe.name} · ${lookName(look)}` : lookName(look)
}

/**
 * One look on the shelf, as a tile: its own wallpaper in the look's paint
 * (call 7 ★B, 11 Dec; none for a look without one), the panel title in that
 * paint over its edge, then its name and, for a Supporter, whether it is the
 * look in use or the one being tried, with a lock on a Supporter look while
 * Supporter is not yours. A wallpaper that moves plays a few seconds when the
 * tile arrives and again on hover or focus, then settles (its still frame
 * under reduced motion). Choosing it loads it into the draft.
 */
function LookTile({ name, look, current, title, locked, sky, chip, onChoose }: { name: string; look: SupporterLook; current: SupporterLook; title: string; locked: boolean; sky: TileSky | null; chip: ReactNode; onChoose: (look: SupporterLook) => void }) {
  const [plays, setPlays] = useState(0)
  const replay = sky?.moving ? () => setPlays(count => count + 1) : undefined
  return <label className="pulse-supporter-look-tile" style={look.finish ? finishVars(look.finish) as CSSProperties : undefined} onPointerEnter={replay} onFocus={replay}>
    <input type="radio" name="supporter-look" value={`look-${name}`} checked={sameLook(look, current)} onChange={() => onChoose(look)} />
    {sky ? <span className="pulse-supporter-look-tile-art" aria-hidden="true">
      <WallpaperCanvas recipe={sky.recipe} paint={look.finish ?? 'none'} seed={sky.seed} winter={sky.winter} play={sky.moving ? plays : undefined} />
    </span> : null}
    <span className="pulse-supporter-look-tile-head" aria-hidden="true">
      {look.finish ? <b className="pulse-paint" data-finish={look.finish} data-text={title}>{title}</b> : <b>{title}</b>}
    </span>
    <small>{name}{chip}</small>
    {locked && supporterOnly(look) ? <SupporterLock /> : null}
  </label>
}
