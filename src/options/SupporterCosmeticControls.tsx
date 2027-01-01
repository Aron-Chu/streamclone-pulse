import { t } from '../ui/uiText.ts'
import { canTryLooks } from '../shared/supporterLooksTrial.ts'
import { useLooksTrial } from './useLooksTrial.ts'
import { SupporterActionButton } from './SupporterActionButton.tsx'
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { FINISH_INTENT_TTL_MS, supporterPerksAllowed, type SupporterEntitlement, type SupporterCosmetics } from '../shared/supporterAccount.ts'
import { DEFAULT_PULSE_WALLPAPER, getSupporterEarlyLook, setPulseWallpaper, setSupporterEarlyFinish, setSupporterLookExtras, type PulseWallpaperFrost, type PulseWallpaperPreference } from '../shared/storage.ts'
import { SUPPORTER_EARLY_FINISH_KEY, earlyLookOf, supporterEarlyAccess, type EarlyLook } from '../shared/supporterEarlyAccess.ts'
import { frostAlpha } from '../ui/panelFrost.ts'
import {
  MAX_SAVED_LOOKS,
  SAMPLE_LOOK,
  lookExtras,
  lookExtrasOf,
  lookStorage,
  sameExtras,
  sameLook,
  sameWallpaper,
  type SupporterLook,
  type SupporterLookExtras,
  type SupporterMotion,
} from '../shared/supporterLook.ts'
import type { SupporterPaintStyle, SupporterTenure } from '../shared/supporterPaint.ts'
import { useReducedMotion } from '../ui/motion/useReducedMotion.ts'
import { finishVars } from '../supporter/kit.ts'
import { CrestIcon } from '../ui/CrestIcon.tsx'
import { SUPPORTER_FINISH_OPTIONS } from '../ui/supporterFinish.ts'
import { PulseBannerLoadError, usePulseBanner } from '../ui/PulseBanner.tsx'
import { usePulseWallpaper } from '../ui/PulseWallpaper.tsx'
import type { CardStage } from './SupporterCard.tsx'
import { SupporterLookPreview } from './SupporterLookPreview.tsx'
import { SupporterMotionField, useSavedLooks, useSupporterPaintStyle } from './SupporterPaintStyleFields.tsx'
import { SupporterIslandsField } from './SupporterIslandsField.tsx'
import { NoSavedEmotes, SupporterWallpaperLibrary, TitleColourField, wallpaperCount, WallpaperCanvas, usePaintFollows, wallpaperRecipe } from './SupporterWallpaperField.tsx'
import { PillRange } from './PillRange.tsx'
import { setPanelTryOn, usePanelBeside } from '../shared/panelTryOn.ts'

/** Under the preview where nothing can be put on Twitch: what trying a look here does. */
/** Under Use on Twitch while nothing is on sale, before and after it is pressed (27 Dec). */
export const FREE_UNTIL_SALE = 'Free until Supporter goes on sale.'
export const TRYING_HERE_ONLY = "Only here. Your Twitch panel doesn't change."
/** The same line in the Settings window beside the panel, which wears the look until the window closes. */
export const TRYING_ON_PANEL = 'Trying it on your panel until you close Settings.'

type Finish = SupporterCosmetics['finish']
/** Where anyone who isn't a Supporter starts: Swirling stars, with the title in the colour it looks best in. */
const START_LOOK: SupporterLook = { ...SAMPLE_LOOK, finish: 'glass', style: 'afterglow' }
const START_EXTRAS: SupporterLookExtras = { motion: START_LOOK.motion, backdrop: START_LOOK.backdrop, intensity: START_LOOK.intensity, style: START_LOOK.style }
// Its cards shaded at least 78% (A, 1 Dec).
const START_WALLPAPER: PulseWallpaperPreference = { ...DEFAULT_PULSE_WALLPAPER, key: 'swirl', scrim: 78 }
/** What pressing Use on Twitch asked for, kept while free looks turn on and their saved look is read. */
type WantedLook = { finish: Finish | null; extras: SupporterLookExtras; wallpaper: PulseWallpaperPreference }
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
 * The Supporter page's pictures, preview and button (Supporter board, 27 Dec:
 * one offer, one preview, one button). The wallpapers sit beside one small
 * sample of the panel, which wears whatever is being tried, and Use on Twitch
 * under it. Picking a picture also sets the title colour it looks best in.
 * Motion, Cards, Title colour, the picture's own row and Save look are one
 * press away in Fine-tune. Your looks shows over the pictures once one is
 * saved. Nothing saves until Use on Twitch is pressed.
 *
 * In the Settings window beside the panel (★ Wide, 30 Dec) there is no sample:
 * the panel wears the look being tried until the window closes, and Use on
 * Twitch sits in a bar over the foot of the page.
 *
 * Use on Twitch, by who presses it:
 * - A Supporter: the title colour goes to the server (when it changed), then
 *   the motion, header light and wallpaper to this browser profile. What is
 *   shown as on Twitch is only ever what was stored, and Revert drops the draft.
 * - Early access (supporterEarlyAccess.ts) and free looks once turned on: the
 *   same, with the title colour kept in this profile, never sent to the server.
 * - Free looks not yet on, where the account state allows them
 *   (`offerTrial`): one press turns them on and puts on the look being shown.
 * - Checkout open, not yet a Supporter: the look can be chosen for when
 *   Supporter starts. The worker keeps it; this profile is untouched until then.
 * - Anyone else only tries looks here, and the line under the preview says so.
 *
 * A look holds its wallpaper (call 7 ★B, 11 Dec); one saved before then keeps
 * the wallpaper being tried. The crest is earned and never chosen.
 */
export function SupporterCosmeticControls({ entitlement, unavailable = false, onSale = false, tenure, onSaved, card, offerTrial = false }: {
  entitlement: SupporterEntitlement | null
  /** With `entitlement` null: the status could not be read, rather than still loading. */
  unavailable?: boolean
  /** The card's rule: checkout open, to a Twitch account, in a build with Twitch sign-in. */
  onSale?: boolean
  /** The crest the preview wears: a Supporter's own, or the sample's. */
  tenure: SupporterTenure
  onSaved?: (cosmetics: SupporterCosmetics) => void
  /** The Supporter card, drawn first; left out, the studio stands alone. */
  card?: (stage: CardStage) => ReactNode
  /** This account state may turn on free looks (the journey decides). */
  offerTrial?: boolean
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
  const [notice, setNoticeText] = useState('')
  // What the button already shows is only announced; a failure or a saved look is also read on the page.
  const [quiet, setQuiet] = useState(false)
  const setNotice = (text: string, announceOnly = false) => { setNoticeText(text); setQuiet(announceOnly) }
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
  const trialApplies = !earlyPreview && !onSale && canTryLooks(entitlement)
  const trial = useLooksTrial(trialApplies)
  const trialActive = trial.on === true
  const earlyOn = earlyPreview || trialActive
  const earlyLook = useEarlyLook(earlyOn)
  const early = earlyOn && earlyLook !== undefined
  const allowed = member || early
  const entitlementState = entitlement?.state
  const entitlementStatus = entitlement?.state === 'ready' ? entitlement.status : undefined
  const cosmetics: SupporterCosmetics | undefined = early
    ? { enabled: earlyLook.finish !== null, finish: earlyLook.finish ?? 'glass' }
    : entitlement?.state === 'ready' ? entitlement.cosmetics : undefined
  // A first early-access or free visit starts on the board's look, ready to use.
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
  // Use on Twitch before free looks are on: the look to put on once it has.
  const [wanted, setWanted] = useState<WantedLook | null>(null)
  // The look shown when free looks were turned off: it stays in the preview, ready to go back on.
  const kept = useRef<WantedLook | null>(null)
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
    // Free looks turned on from Use on Twitch keep the look that button was pressed on.
    const keep = wanted ?? (allowed ? null : kept.current)
    kept.current = null
    if (keep) {
      setFinish(keep.finish)
      setExtrasDraft(keep.extras)
      setWallpaperDraft(keep.wallpaper)
    } else {
      if (!(firstAnswer && chosenWhileChecking.current)) setFinish(allowed && !earlyFresh ? activeFinish : START_LOOK.finish)
      setExtrasDraft(earlyFresh ? START_EXTRAS : null)
      setWallpaperDraft(earlyFresh ? START_WALLPAPER : null)
    }
    // A kept look has its own message: turning it off says so.
    if (!keep) setNotice('')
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
      setNotice(response.finish && label ? `Your look, with a ${label.toLowerCase()} title, will be applied when your Supporter membership is confirmed.` : value === null ? 'Saved choice cleared.' : 'Could not save this choice. Please try again.')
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
  const dirty = earlyFresh || finish !== appliedFinish || extrasChanged || wallpaperChanged
  // What a non-Supporter started on: the saved choice, or the board's look.
  const startFinish = intent ?? START_LOOK.finish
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

  // Play sample: a wallpaper that moves plays its sample pace again.
  const [samplePlays, setSamplePlays] = useState(0)
  const playSample = useCallback(() => setSamplePlays(count => count + 1), [])

  const studio = useRef<HTMLDivElement>(null)
  const useButton = useRef<HTMLButtonElement>(null)
  /** The picture to land on: the one being tried, else the first. */
  const pictureInput = () => studio.current?.querySelector<HTMLInputElement>('input[name="supporter-wallpaper"]:checked')
    ?? studio.current?.querySelector<HTMLInputElement>('input[name="supporter-wallpaper"]')

  // Title colour follows the picture until one is picked by hand.
  const [follows, setFollows] = usePaintFollows()
  function selectFinish(value: Finish | null) {
    if (unknown) return
    if (lastAppliedKey.current === null) chosenWhileChecking.current = true
    setFinish(value)
    setNotice('')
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
  /** Let them adapt: drops a Steady saved before Cards was one row. */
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
    if (!allowed || pending.current || !dirty || !banner.ready || (early && !earlyPreview && !trialActive)) return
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
      setNotice(t('Your look is on your Twitch panel.'), true)
    } catch {
      if (current === generation.current) {
        if (!finishSaved) savedCosmetics.current = null
        // A paint the server saved is worn everywhere; the draft keeps motion,
        // backdrop and wallpaper, so Use on Twitch retries just those and Revert
        // shows what is worn now.
        setNotice(finishChanged && finishSaved ? 'Your title colour saved, but the rest of your look did not. Please try again.' : 'Could not save. Please try again.')
      }
    } finally {
      if (current === generation.current) {
        pending.current = false
        setBusy(false)
      }
    }
  }
  /** Free looks not yet on: one press turns them on, and the look goes on once they are (the effect below). */
  function startAndUse() {
    if (wanted || trial.pending) return
    const now = { finish, extras, wallpaper }
    setWanted(now)
    setExtrasDraft(now.extras)
    setWallpaperDraft(now.wallpaper)
    setNotice('')
    void trial.start()
  }
  /** Turns free looks off: the look leaves Twitch at once and stays here. */
  async function turnOff() {
    if (busy || wanted || trial.pending) return
    kept.current = { finish, extras, wallpaper }
    if (await trial.stop()) {
      setNotice(t('Your look is off Twitch. It stays here if you want it back.'))
      useButton.current?.focus()
    } else {
      kept.current = null
      setNotice(t('Could not turn your look off. Please try again.'))
    }
  }
  useEffect(() => {
    if (!wanted || trial.pending) return
    if (allowed) {
      if (!banner.ready || finish !== wanted.finish || !sameExtras(extras, wanted.extras) || !sameWallpaper(wallpaper, wanted.wallpaper)) return
      setWanted(null)
      void equip()
    } else if (!unknown) {
      // They did not turn on: the line under the button says why.
      setWanted(null)
    }
  })
  function revert() {
    if (busy) return
    setFinish(appliedFinish)
    setExtrasDraft(null)
    setWallpaperDraft(null)
    setNotice('')
    // Revert leaves with the draft: focus stays on the button beside it.
    useButton.current?.focus()
  }

  const names = savedNames(saved.looks)
  const isSaved = saved.looks.some(item => sameLook(item, look))
  const shelfFull = saved.looks.length >= MAX_SAVED_LOOKS
  const canSave = allowed && (finish !== null || wornWallpaper !== null) && !isSaved
  async function saveLook() {
    if (!canSave || shelfFull) return
    try {
      await saved.write([...saved.looks, look])
      setNotice(`Saved ${lookLabel(look)} to your looks, above the pictures.`)
    } catch {
      setNotice("Could not save that look. Try again.")
    }
  }
  async function removeLook(item: SupporterLook, name: string) {
    try {
      await saved.write(saved.looks.filter(existing => !sameLook(existing, item)))
      setNotice(`Removed ${name} from your looks.`)
      ;(studio.current?.querySelector<HTMLInputElement>('input[name="supporter-look"]') ?? pictureInput())?.focus()
    } catch {
      setNotice("Could not remove that look. Try again.")
    }
  }

  /** The look on Twitch now, marked among the saved ones. */
  const equippedLook: SupporterLook = { finish: appliedFinish, ...base, wallpaper: wallpaperBase }
  // The preview draws exactly what using it would store.
  const preview = lookStorage(extras, paint.style, banner.value)
  // The preview wears a Supporter's own look, the sample, or a look being tried; unlabelled while membership is unknown.
  const shown = unknown ? undefined : allowed ? (dirty ? 'trying' : 'own') : sameLook(look, START_LOOK) && !wallpaperChanged ? 'sample' : 'trying'

  // Use on Twitch and the line under it. While the first answer or the free
  // looks' own read is pending the button is truly disabled, so it can't hold
  // focus and turn into a start under the person's finger. Once pressed it
  // stays the same button, in the tab order, until the look is on.
  const reading = !wanted && (unknown || (trialApplies && trial.on === undefined && !trial.failed))
  const claims = trialApplies && offerTrial && trial.on === false && !trial.failed
  const usable = reading || wanted !== null || allowed || claims
  const working = wanted !== null || busy
  const idle = !working && allowed && !dirty
  // Beside the panel, the panel wears the look being tried and Use on Twitch floats over the page's foot.
  const beside = usePanelBeside()
  const line: { text: ReactNode; trial?: string } | null =
    wanted ? { text: t(FREE_UNTIL_SALE), trial: 'starting' }
      : entitlement === null ? { text: t(unavailable ? 'Supporter status unavailable' : 'Checking Supporter status…') }
      : trialActive ? { trial: 'active', text: t(FREE_UNTIL_SALE) }
      : trialApplies && trial.failed ? { trial: 'error', text: t('Could not put your look on Twitch. Reopen Supporter and try again.') }
      : claims ? { trial: 'available', text: t(FREE_UNTIL_SALE) }
      : tryOnly && !reading ? { text: t(beside ? TRYING_ON_PANEL : TRYING_HERE_ONLY) }
      : null
  const chosen = finish !== null && finish === intent && !extrasChanged
  // The start look needs no choice (A, 1 Dec): the offer waits for a colour or look tried.
  const choosable = finish !== null && !chosen && (finish !== startFinish || extrasChanged)
  const useIt = usable ? <button ref={useButton} type="button" className="pulse-journey-primary" data-supporter-use=""
      disabled={reading} aria-busy={working || undefined} aria-disabled={working || idle || (allowed && !banner.ready) || undefined}
      onClick={() => { if (working || idle) return; if (allowed) void equip(); else if (claims) startAndUse() }}>
      {t(wanted ? 'Starting…' : busy ? 'Saving...' : idle ? 'On Twitch now' : 'Use on Twitch')}
    </button> : null
  const useLines = <>
    {allowed && dirty && !earlyFresh && !wanted ? <SupporterActionButton type="button" className="pulse-journey-inline-link" disabled={busy} onClick={revert}>{t('Revert')}</SupporterActionButton> : null}
    {!allowed && !unknown && !tryOnly ? <>
      {choosable ? <SupporterActionButton type="button" disabled={intentBusy} aria-busy={intentBusy} onClick={() => void chooseForLater(finish)}>
        {intentBusy ? 'Saving...' : 'Use this look when Supporter starts'}
      </SupporterActionButton> : null}
      {intent ? <SupporterActionButton aria-busy={intentBusy || undefined} type="button" disabled={intentBusy} onClick={() => void chooseForLater(null)}>{t('Clear choice')}</SupporterActionButton> : null}
      <p className="pulse-supporter-use-line" data-supporter-finish-intent={intent ?? 'none'}>
        {intentLabel
          ? 'Your choice is applied automatically when your Supporter membership is confirmed. We keep it for 7 days.'
          : 'Preview is free. Choose a look now and it applies when your Supporter membership starts. We keep this choice for 7 days.'}
      </p>
    </> : null}
    {line ? <p className="pulse-supporter-use-line" role="status">{line.text}</p> : null}
    {trialActive && !wanted && !earlyFresh ? <SupporterActionButton type="button" className="pulse-journey-inline-link" data-supporter-turn-off="" disabled={busy || trial.pending} onClick={() => void turnOff()}>{t('Turn off my look')}</SupporterActionButton> : null}
    {tryOnly && savedEarlier ? <p className="pulse-supporter-use-line" data-supporter-finish-intent={intent ?? 'none'}>
      Saved earlier: a {savedEarlier.label.toLowerCase()} title, until {savedEarlier.date}.{' '}
      <SupporterActionButton aria-busy={intentBusy || undefined} className="pulse-supporter-remove-intent" type="button" disabled={intentBusy} onClick={() => void chooseForLater(null)}>{t('Remove')}</SupporterActionButton>
    </p> : null}
    <p className={quiet || !notice ? 'pulse-supporter-save-status pulse-visually-hidden' : 'pulse-supporter-save-status pulse-supporter-use-line'} role="status">{notice}</p>
  </>

  const paused = busy || unknown || wanted !== null
  const wallpaperKey = JSON.stringify(wallpaper)
  useEffect(() => {
    if (beside && !unknown) void setPanelTryOn(beside, { ...wallpaper, finish }).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beside, unknown, finish, wallpaperKey])
  return <>
    {card?.({ early: earlyPreview, trial: trial.on !== undefined || trial.failed })}
    <div ref={studio} className="pulse-supporter-studio" data-preview-finish={finish ?? 'default'} data-supporter-perks={unknown ? 'pending' : allowed ? 'on' : 'locked'}>
      <SupporterWallpaperLibrary
        value={wallpaper}
        finish={finish}
        follows={follows}
        disabled={paused}
        onChange={chooseWallpaper}
        onPaint={selectFinish}
        lead={saved.looks.length ? <fieldset className="pulse-supporter-look-set" disabled={paused}>
          <legend className="pulse-supporter-look-label">{t('Your looks')}</legend>
          <div className="pulse-supporter-look-tiles" data-supporter-tiles="looks">
            {saved.looks.map((item, index) => <span key={`${index}-${names[index]}`} className="pulse-supporter-saved-look">
              <LookTile name={names[index]!} look={item} fallback={wallpaper} current={look} onTwitch={allowed && sameLook(item, equippedLook)} onChoose={chooseLook} />
              <button type="button" className="pulse-supporter-look-remove" aria-label={`Remove ${names[index]} from your looks`} onClick={() => void removeLook(item, names[index]!)}>×</button>
            </span>)}
          </div>
        </fieldset> : undefined}
        preview={beside ? undefined : <WallpaperLivePreview recipe={wornWallpaper} wallpaper={wallpaper} finish={finish} paint={preview.paint} tenure={tenure} shown={shown} plays={samplePlays}>
          <div className="pulse-supporter-use" data-looks-trial={line?.trial}>{useIt}{useLines}</div>
        </WallpaperLivePreview>}
        rest={pictureRow => <FineTune>
          {pictureRow}
          <SupporterMotionField motion={extras.motion} finish={finish} moving={wornWallpaper?.moving ? wornWallpaper : null} wallpaperStill={wallpaper.still === true} disabled={paused} onChoose={chooseMotion} onPlaySample={playSample} />
          <SupporterIslandsField wallpaper={wallpaper} worn={wornWallpaper !== null} disabled={paused} onShade={chooseShade} onAdapt={adaptIslands} />
          <TitleColourField finish={finish} wallpaper={wornWallpaper} follows={follows} disabled={paused} onChange={(next, follow) => { selectFinish(next); if (follow !== undefined) setFollows(follow) }} />
          {member ? <fieldset className="pulse-supporter-backdrop" disabled={paused}>
            <label className="pulse-settings-toggle-row">
              <span className="pulse-settings-label">{t('Header light')}</span>
              <input type="checkbox" className="pulse-settings-toggle" checked={extras.backdrop} onChange={event => setExtras(event.target.checked
                ? { ...extras, backdrop: true, style: base.style ?? 'afterglow' }
                : { motion: extras.motion, backdrop: false, intensity: extras.intensity })} />
            </label>
            {extras.backdrop ? <PillRange className="pulse-supporter-intensity" label="Intensity" min={10} max={70} step={5} value={extras.intensity} onChange={intensity => setExtras({ ...extras, intensity })} /> : null}
          </fieldset> : null}
          {canSave ? shelfFull
            ? <p className="pulse-supporter-detail">{t('You can keep {count} looks. Remove one to save this one.').replace('{count}', String(MAX_SAVED_LOOKS))}</p>
            : <SupporterActionButton type="button" className="pulse-supporter-save-look" onClick={() => void saveLook()}>{t('Save look')}</SupporterActionButton> : null}
        </FineTune>}
      />
      {banner.loadError ? <PulseBannerLoadError onRetry={() => void banner.reload()} /> : null}
      {member || unknown ? null : <SupporterGets trial={trialApplies && trial.on !== undefined} />}
    </div>
    {beside ? <div className="pulse-supporter-use pulse-supporter-use-bar" data-looks-trial={line?.trial}>
      <div className="pulse-supporter-use-say"><b>{wornWallpaper?.name ?? t('No wallpaper')}</b>{useLines}</div>
      {wornWallpaper ? <PillRange className="pulse-supporter-use-shade" label="Shade" min={40} max={95} step={5} value={wallpaper.scrim} disabled={paused} ariaLabel={`Card darkness, at least ${wallpaper.scrim}%`} onChange={chooseShade} /> : null}
      {useIt}
    </div> : null}
  </>
}

/** Fine-tune: the look's finer controls behind one row, closed until asked for (Supporter board, 27 Dec). */
function FineTune({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return <div className="pulse-supporter-fine-tune">
    <button type="button" className="pulse-supporter-fine-toggle" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(was => !was)}>
      <b>{t('Fine-tune')}</b><span>{t('Motion, cards, title colour')}</span>
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4" /></svg>
    </button>
    {open ? <div id={id} className="pulse-supporter-look">{children}</div> : null}
  </div>
}

/** What Supporter adds, for anyone who isn't one: three things, each with a small picture of it. */
function SupporterGets({ trial }: { trial: boolean }) {
  const sea = wallpaperRecipe('wave')
  const items = [
    { title: wallpaperCount(), text: t('Some move with chat. Emote rain is one.'), art: sea ? <WallpaperCanvas recipe={sea} paint={sea.paint} seed={7} lazy /> : null },
    { title: t('Matching title'), text: t('Its colour follows your picture.'), art: <><CrestIcon size={18} /><span className="pulse-supporter-gets-title">StreamPulse</span></> },
    // Free looks stay in this browser; the crest in chat is a membership's.
    { title: t('Crest and name in chat'), text: t(trial ? 'Other StreamPulse users see it. Not part of the free looks.' : 'Other StreamPulse users see it.'), art: <><CrestIcon size={18} /><span className="pulse-supporter-gets-name">your_name</span></> },
  ]
  return <ul className="pulse-supporter-gets" aria-label={t('What Supporter adds')}>
    {items.map(item => <li key={item.title}><span className="pulse-supporter-gets-art" aria-hidden="true">{item.art}</span><b>{item.title}</b><span>{item.text}</span></li>)}
  </ul>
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
 * The page's one preview (Supporter board, 27 Dec), beside the pictures and in
 * view while they scroll: the panel's title card and live numbers over the
 * wallpaper being tried, frosted as the panel's cards are. `children` is Use
 * on Twitch and the line under it. On a narrow window it sits over the pictures.
 */
function WallpaperLivePreview({ recipe, wallpaper, finish, paint, tenure, shown, plays, children }: {
  recipe: ReturnType<typeof wallpaperRecipe>
  wallpaper: PulseWallpaperPreference
  finish: Finish | null
  paint: SupporterPaintStyle
  tenure: SupporterTenure
  shown?: 'own' | 'sample' | 'trying'
  plays: number
  children: ReactNode
}) {
  const [stage, setStage] = useState<HTMLDivElement | null>(null)
  const [painted, setPainted] = useState<{ canvas: HTMLCanvasElement | null; count: number }>({ canvas: null, count: 0 })
  const onPaint = useCallback((canvas: HTMLCanvasElement) => setPainted(last => ({ canvas, count: last.count + 1 })), [])
  useSampleFrost(stage, painted.canvas, painted.count, wallpaper.frost ?? 'adapt', wallpaper.scrim)
  const reduced = useReducedMotion()
  const moves = recipe?.moving === true && !wallpaper.still
  return <aside className="pulse-wallpaper-aside" aria-label={t('Live preview')}>
    <div className="pulse-wallpaper-preview" data-supporter-wallpaper={recipe?.key} style={{ '--pulse-scrim': wallpaper.scrim / 100 } as CSSProperties}>
      {recipe ? <WallpaperCanvas className="pulse-wallpaper-preview-art" recipe={recipe} paint={finish ?? 'none'} seed={wallpaper.seed} onPaint={onPaint} play={moves && !reduced ? plays : undefined} winter={wallpaper.winter === true} /> : null}
      <div ref={setStage} className="pulse-supporter-sample-stage" data-frost={wallpaper.frost ?? 'adapt'}>
        <SupporterLookPreview finish={finish} paint={paint} tenure={tenure} shown={shown} />
        <NoSavedEmotes recipe={recipe} line />
      </div>
    </div>
    {children}
  </aside>
}

/** A look's name: its picture's, else its title colour's. */
function lookLabel(look: SupporterLook): string {
  const colour = SUPPORTER_FINISH_OPTIONS.find(option => option.id === look.finish)?.label
  return wallpaperRecipe(look.wallpaper?.key ?? null)?.name ?? (colour ? `${colour} title` : 'No wallpaper')
}

/** The saved looks' names; two with the same picture are told apart by a number. */
function savedNames(looks: SupporterLook[]): string[] {
  const labels = looks.map(lookLabel)
  return labels.map((label, index) => {
    const nth = labels.slice(0, index).filter(other => other === label).length
    return nth ? `${label} ${nth + 1}` : label
  })
}

/**
 * One saved look, as a tile like the wallpapers': its own picture in its title
 * colour, then its name and whether it is on Twitch now. A look saved before
 * looks held a wallpaper draws the one being tried (`fallback`). A wallpaper
 * that moves plays a few seconds when the tile arrives and again on hover or
 * focus, then settles. Choosing it tries it.
 */
function LookTile({ name, look, fallback, current, onTwitch, onChoose }: { name: string; look: SupporterLook; fallback: PulseWallpaperPreference; current: SupporterLook; onTwitch: boolean; onChoose: (look: SupporterLook) => void }) {
  const [plays, setPlays] = useState(0)
  const worn = look.wallpaper ?? fallback
  const recipe = wallpaperRecipe(worn.key)
  const moving = recipe?.moving === true && !worn.still
  const replay = moving ? () => setPlays(count => count + 1) : undefined
  return <label className="pulse-wallpaper-pic pulse-supporter-look-tile" onPointerEnter={replay} onFocus={replay}>
    <input type="radio" name="supporter-look" value={`look-${name}`} checked={sameLook(look, current)} onChange={() => onChoose(look)} />
    <span className="pulse-wallpaper-pic-art" aria-hidden="true">
      {recipe ? <WallpaperCanvas recipe={recipe} paint={look.finish ?? 'none'} seed={worn.seed} winter={worn.winter === true} play={moving ? plays : undefined} />
        : <b className="pulse-paint pulse-supporter-look-plain" data-finish={look.finish ?? undefined} data-text="StreamPulse" style={look.finish ? finishVars(look.finish) as CSSProperties : undefined}>StreamPulse</b>}
    </span>
    <span className="pulse-wallpaper-pic-name"><span>{name}</span></span>
    {onTwitch ? <small data-chip="equipped">{t('On Twitch now')}</small> : null}
  </label>
}
