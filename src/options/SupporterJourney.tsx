import { t } from '../ui/uiText.ts'
import { SupporterActionButton } from './SupporterActionButton.tsx'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { SeenInChatLink } from './SupporterChatBadgeControls.tsx'
import type { BackgroundResponse } from '../shared/messages.ts'
import { POLICY_LINKS, deviceLinkWithCode, productLink } from '../shared/portalLinks.ts'
import {
  ACCOUNT_REVISION_KEY,
  SUPPORTER_REVISION_KEY,
  supporterPerksAllowed,
  type SupporterAccountAction,
  type SupporterAccountState,
  type SupporterEntitlement,
  type SupporterUnavailableReason,
  type SupporterBillingState,
  type SupporterDevicesState,
} from '../shared/supporterAccount.ts'
import { DEVICE_LINK_ENABLED, TESTER_LINK_IN_DEVELOPER } from '../shared/deviceLink.ts'
import { DEFAULT_SUPPORTER_PAINT, supporterTenureForMonths } from '../shared/supporterPaint.ts'
import {
  TWITCH_SIGNIN_STAGE,
  type TwitchAccountDeleteResult,
  type TwitchAccountExportResult,
  type TwitchSignInMode,
  type TwitchSignInResponse,
  type TwitchSignInStage,
  type TwitchSignInStatus,
} from '../shared/twitchSignIn.ts'
import { PulseSectionCard } from '../ui/PulseSectionCard.tsx'
import { ButtonIcon } from '../ui/ButtonIcon.tsx'
import { usePulseBanner } from '../ui/PulseBanner.tsx'
import { SUPPORTER_FINISH_OPTIONS } from '../ui/supporterFinish.ts'
import { EARLY_ACCESS_LINE } from '../ui/supporterOffer.ts'
import { SupporterCard, type CardIdentity, type CardLook, type CardStage, type CardStatus } from './SupporterCard.tsx'
import { TwitchGlitch, twitchOutcomeMessage } from './TwitchAccountConnection.tsx'
import { usePortalOrigin } from './usePortalOrigin.ts'
import { openPortal } from './openPortal.ts'
import { usePulseWallpaper } from '../ui/PulseWallpaper.tsx'
import { wallpaperRecipe } from './SupporterWallpaperField.tsx'
import { ACCOUNT_FOLLOWS_COPY, AccountFollows, FirstSignInMove } from './FirstSignInMove.tsx'
import type { MyMomentsSnapshot } from '../shared/myMoments.ts'
import { ACCOUNT_DELETE_PHRASE, ACCOUNT_SELF_SERVICE_ENABLED } from '../shared/accountSelfService.ts'

/**
 * Account and Supporter membership as one journey, drawn as the Account &
 * Supporter page's card (round 3, offer A). A member reads who they are; the
 * card's foot is this journey: the price with one button, or a member's look
 * and billing. Where nothing is on sale there is no card (B, 30 Nov): the
 * Looks library's lock note says so. The Account card closes the page with the
 * sign-in. `children` (Your look) and `publicCard` (Seen in chat) follow the
 * card, in one column. Your look, given as a function, draws the card itself
 * with its own banner (S1, 29 Nov), so the banner previews the look being tried.
 *
 * Supporter is on sale only when the server says checkout is open and this
 * build has Twitch sign-in: Continue with Twitch → Become a Supporter (Stripe
 * Checkout through the worker's bearer) → Billing and receipts on Stripe (a
 * recent Twitch check when the server asks) → Sign out. Reinstalling or
 * another browser gets Supporter back by signing in with the same Twitch
 * account. An unknown answer never shows a price or a buy button.
 *
 * With Twitch sign-in compiled off (every store build) Supporter is never on
 * sale here: no card, only the free try-on in the library. Invited testers start the
 * device link under Developer, never here: it is not a purchase. This page
 * still shows a pending code and the connection once approved. Firefox builds
 * leave the device link out (deviceLink.ts).
 *
 * The worker owns credentials, polling secrets and every HTTP request; this
 * page receives safe projections and asks it to act. Nothing here asserts an
 * entitlement locally: paid access appears only after the server projects it.
 */

// USD only at launch, matching the public /supporter page.
const PRICE = 'US$4.99'
const PRICE_PERIOD = 'a month'
/** The offer's not-on-sale sentence (Supporter board, 27 Dec), word for word from the board. */
export const NOT_ON_SALE_LINE = 'Not on sale yet; planned at US$4.99 a month.'
/** Reads after a purchase or payment wait stop after this long; focus still refreshes. */
export const MEMBERSHIP_WATCH_MS = 15 * 60_000
/** Backoff for those reads while the page is visible. */
export const MEMBERSHIP_WATCH_DELAYS_MS = [5_000, 5_000, 10_000, 10_000, 15_000, 20_000, 30_000] as const
/** Focus and visibility re-read membership at most this often. */
export const MEMBERSHIP_WAKE_DEBOUNCE_MS = 5_000

/** The account journey's shared vocabulary (spec §4), exact strings. */
export const ACCOUNT_COPY = {
  continueWithTwitch: 'Continue with Twitch',
  openingTwitch: 'Opening Twitch…',
  differentAccount: 'Use a different Twitch account',
  // "Not you?" (board C1): one confirm, then the forced Twitch window.
  notYou: 'Not you?',
  notYouHeading: (name: string) => `Sign out ${name} on this browser?`,
  notYouSentFirst: 'Changes not yet sent are sent first.',
  notYouForget: (name: string, historySynced: boolean) => historySynced
    ? `Then this browser forgets ${name}’s saves and history. Saves and synced history stay in the account. Notes saved here while signed in are removed.`
    : `Then this browser forgets ${name}’s saves. They stay in the account. Watched history and notes saved here while signed in are removed.`,
  notYouSwitch: 'Sign out and switch',
  notYouKeep: (name: string) => `Keep ${name}`,
  followsHint: 'Signed out, everything still works on this browser. It just doesn’t follow you.',
  // The Account card's sign-in row (S1, 29 Nov), word for word from the board.
  signInHint: 'Sign in to keep your saves and your Supporter look on every computer.',
  manageSubscription: 'Manage subscription',
  signOut: 'Sign out',
  signOutEverywhere: 'Sign out everywhere',
  openAccountPage: 'Open account page',
  yourDataHint: 'On the StreamPulse website. Sign in there with the same Twitch account.',
  // Download and delete here (account route A, 1 Dec), behind ACCOUNT_SELF_SERVICE_ENABLED.
  yourDataRow: 'Download a copy, or delete your account',
  yourDataTwitchHint: 'Twitch may open to check it’s you.',
  download: 'Download',
  downloading: 'Downloading…',
  downloaded: (name: string) => `Your data is downloading as ${name}.`,
  confirmDownloadBody: 'For your security, downloading your data needs a Twitch check from the last 10 minutes. Nothing was downloaded.',
  deleteOpen: 'Delete account…',
  deleteHeading: 'Delete your StreamPulse account?',
  deleteBody: 'This removes the account and what’s on it: saves, synced watched history and Seen in chat. Every browser and extension signed in to it is signed out. An active Supporter membership ends now. This can’t be undone.',
  deleteStays: 'Saves kept only on this browser stay here.',
  deleteTwitch: 'Twitch opens to check it’s you before anything is deleted.',
  deleteConfirm: 'Delete account',
  deleting: 'Deleting account…',
  deleteKeep: 'Keep account',
  deleted: 'Account deleted. This browser is signed out, and everything still works here.',
  // The delete's answer was lost; a sign-out everywhere would look the same.
  deletedInferred: 'Your account looks deleted: it no longer accepts this browser’s sign-in, so this browser is signed out. If you sign in on the website and your account’s saves are still there, it wasn’t deleted.',
  deleteUnknown: 'We couldn’t tell if the delete finished.',
  checkAgain: 'Check again',
  checking: 'Checking…',
  useWebsite: 'Use the website to download or delete this account.',
  becomeSupporter: 'Become a Supporter',
  manageOnStripe: 'Manage on Stripe',
  signupsClosed: 'Supporter sign-ups are not open yet.',
  comingSoon: 'Twitch sign-in is coming soon.',
  testersOnly: 'Twitch sign-in is open to invited testers right now.',
  signedInWithTwitch: 'Signed in with Twitch',
  confirmHeading: 'Confirm it\'s you',
  confirmBody: 'For your security, managing your subscription needs a Twitch check from the last 10 minutes.',
  wrongAccount: 'This subscription belongs to a different Twitch account. Sign out, then Continue with Twitch with the account you subscribed with.',
  confirmEverywhereBody: 'For your security, signing out everywhere needs a Twitch check from the last 10 minutes. Nothing was signed out.',
  // Round 3, offer A: price terms once, under the button. Not on sale there is no card (B, 30 Nov).
  signedOutTerms: 'Continue with Twitch, then pay on Stripe. Renews monthly until you cancel; you keep it to the end of the paid month. Tax shown before you pay.',
  signedInTerms: (who: string) => `${who} Pay on Stripe. Renews monthly until you cancel; you keep it to the end of the paid month. Tax shown before you pay.`,
  onNow: 'On now',
  change: 'Change',
  billing: 'Billing and receipts on Stripe',
} as const

/**
 * The wait a 429 `try_later` from Checkout or the portal names (backend
 * Retry-After): the clock time it ends, and roughly how long that is. The
 * worker sends nothing before it, so the page never retries on its own.
 */
export function retryWaitCopy(retryAt: number, now = Date.now()): { at: string; span: string } {
  const minutes = Math.max(1, Math.ceil((retryAt - now) / 60_000))
  const hours = Math.round(minutes / 60)
  const span = minutes < 60 ? `about ${minutes} minute${minutes === 1 ? '' : 's'}` : `about ${hours} hour${hours === 1 ? '' : 's'}`
  const at = new Date(retryAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return { at, span }
}

export function tryLaterCopy(kind: 'checkout' | 'portal', retryAt: number, now = Date.now()): string {
  const { at, span } = retryWaitCopy(retryAt, now)
  return kind === 'checkout'
    ? `Checkout was opened too many times in a short while, so it is paused for this account. This attempt started nothing and charged nothing. Try again after ${at} (${span}).`
    : `Subscription management was opened too many times in a short while, so it is paused for this account. Your membership is unchanged. Try again after ${at} (${span}).`
}

/** The wait a Retry-After names, written as Checkout's is; the plain words when the server named none. */
function tryAgainCopy(retryAfterSeconds: number | undefined, plain: string, now = Date.now()): string {
  if (retryAfterSeconds === undefined || retryAfterSeconds <= 0) return plain
  const { at, span } = retryWaitCopy(now + retryAfterSeconds * 1000, now)
  return `Try again after ${at} (${span}).`
}

/** Outcomes that hand Download and Delete back to the website's Account page. */
const DATA_ON_WEBSITE = new Set<TwitchAccountExportResult | TwitchAccountDeleteResult>(['browser_sign_in_required', 'not_available', 'disabled', 'too_large'])
const NOT_HERE_YET = 'Download and delete aren’t available in the extension yet. Use the website to download or delete this account.'

/** What a Download that saved nothing says, beside the Account card's rows. */
export function exportOutcomeCopy(result: TwitchAccountExportResult, retryAfterSeconds?: number): string {
  switch (result) {
    case 'browser_sign_in_required': return ACCOUNT_COPY.useWebsite
    case 'not_available': case 'disabled': return NOT_HERE_YET
    case 'too_large': return 'Your data is too large to download in the extension. Use the website to download it.'
    case 'wrong_account': return 'Twitch confirmed a different Twitch account than the one signed in here. Nothing was downloaded.'
    case 'sign_in_required': return 'Your sign-in ended on this browser. Continue with Twitch, then try again.'
    case 'try_later': return `Too many attempts. ${tryAgainCopy(retryAfterSeconds, 'Wait a few minutes, then try again.')}`
    case 'busy': return 'A Twitch sign-in is already open. Finish or close it, then try again.'
    case 'step_up_failed': case 'step_up_required': return 'The Twitch check didn’t finish, so nothing was downloaded. Try again.'
    // Only a request that never reached the service points at the connection.
    case 'failed': return 'The download couldn’t be made. Check your connection and try again.'
    default: return 'The download couldn’t be made. Account services are unavailable right now. Please try again later.'
  }
}

/** What a Delete that did not delete says; `deleted` and `unknown` included for completeness. */
export function deleteOutcomeCopy(result: TwitchAccountDeleteResult, retryAfterSeconds?: number): string {
  switch (result) {
    case 'browser_sign_in_required': return ACCOUNT_COPY.useWebsite
    case 'not_available': case 'disabled': return NOT_HERE_YET
    case 'kept': return 'Your account is still here. The delete didn’t finish, so try again.'
    case 'cancelled': return 'The Twitch check was closed, so nothing was deleted.'
    case 'wrong_account': return 'Twitch confirmed a different Twitch account than the one signed in here. Nothing was deleted.'
    case 'sign_in_required': return 'Your sign-in ended on this browser. Continue with Twitch, then try again.'
    case 'confirmation_required': return `Type ${ACCOUNT_DELETE_PHRASE}, then try again. Nothing was deleted.`
    case 'billing_pending': return `Billing is still settling. ${tryAgainCopy(retryAfterSeconds, 'Try again in a minute.')} Nothing was deleted.`
    case 'subscription_active': return 'This server can’t cancel your Supporter membership yet, so nothing was deleted.'
    case 'try_later': return `Too many attempts. ${tryAgainCopy(retryAfterSeconds, 'Wait a few minutes, then try again.')} Nothing was deleted.`
    case 'busy': return 'A Twitch sign-in is already open. Finish or close it, then try again. Nothing was deleted.'
    case 'step_up_failed': return 'The Twitch check didn’t finish, so nothing was deleted. Try again.'
    case 'failed': return 'The delete couldn’t be sent. Check your connection and try again.'
    case 'deleted': return ACCOUNT_COPY.deleted
    case 'unknown': return ACCOUNT_COPY.deleteUnknown
    default: return 'The delete didn’t finish. Account services are unavailable right now. Please try again later.'
  }
}

/** Saves the export as a file through the page's own download, with no downloads permission. Returns its name. */
export function saveAccountExport(data: unknown, now = new Date()): string {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const name = `streampulse-account-${day}.json`
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()
  // The click starts the download before the next task; the URL can go after.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return name
}

type Intent = 'purchase' | 'connect' | null
/**
 * Where an action's outcome is reported: the card footer, or the Account card
 * that closes the page. Each action reports beside the control that started it.
 */
/** `top`: Sign out in the row over the page, so its outcome is told there. */
type NoticeAt = 'card' | 'account' | 'top'
// This tab's journey survives a reload of settings; it is a flow name only.
const INTENT_KEY = 'pulse.supporterJourneyIntent.v1'
function storedIntent(): Intent {
  try {
    const value = sessionStorage.getItem(INTENT_KEY)
    return value === 'purchase' || value === 'connect' ? value : null
  } catch { return null }
}
function storeIntent(value: Intent): void {
  try {
    if (value) sessionStorage.setItem(INTENT_KEY, value)
    else sessionStorage.removeItem(INTENT_KEY)
  } catch { /* Storage restrictions only lose the continuation hint. */ }
}

const UNAVAILABLE_COPY: Record<SupporterUnavailableReason, string> = {
  not_deployed: "Supporter isn't available yet.",
  temporarily_unavailable: 'Supporter status is briefly unavailable. Check again in a moment.',
  environment_mismatch: "Supporter isn't available in this version.",
}

/** Why a signed-out page is signed out, when the user did not just choose it. */
function signedOutNotice(state: SupporterAccountState['state'], twitchOn: boolean): string | null {
  if (state === 'relink_required') return twitchOn ? 'You were signed out on this browser. Continue with Twitch to sign in again.' : 'This extension was disconnected from your StreamPulse account.'
  if (state === 'denied') return `The last tester connection request was declined.${TESTER_RESTART}`
  if (state === 'expired') return `The last tester connection request expired before it was approved.${TESTER_RESTART}`
  return null
}

/** Only builds with Developer tools offer the tester link; the notice never names a button the page lacks. */
const TESTER_RESTART = TESTER_LINK_IN_DEVELOPER ? ' Start again under Developer.' : ''

/** A short, non-secret reference that matches the one streampulse.stream shows. */
export function accountReference(accountId: string): string {
  return `··${accountId.replace(/-/g, '').slice(-6)}`
}

function shortDate(value: string | undefined, year = true): string | null {
  if (!value || !Number.isFinite(Date.parse(value))) return null
  return new Date(value).toLocaleDateString([], year ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' })
}

/**
 * One short line from the snapshot's optional renewal fields: "Cancels on" after
 * a cancel at period end, else "Renews on". Older servers send neither: no line.
 */
export function renewalLine(entitlement: SupporterEntitlement | null | undefined): { kind: 'ends' | 'auto'; text: string } | null {
  if (entitlement?.state !== 'ready' || entitlement.status !== 'active') return null
  const ends = entitlement.renewal === 'ends' ? shortDate(entitlement.endsOn, false) : null
  if (ends) return { kind: 'ends', text: `Cancels on ${ends}` }
  const renews = entitlement.renewal === 'auto' ? shortDate(entitlement.renewsOn, false) : null
  return renews ? { kind: 'auto', text: `Renews on ${renews}` } : null
}

/** The paint a new Supporter wears when they did not choose one before paying. */
const DEFAULT_FINISH = 'halo'

/** Moves to the Your look studio's current choice. */
function showLooks(): void {
  const studio = document.querySelector<HTMLElement>('.pulse-supporter-studio')
  if (!studio) return
  studio.scrollIntoView?.({ block: 'start' })
  // The tab shown now: its picked look, else its first control, else the tab itself.
  // The wallpaper grid's family tabs only filter pictures, so they are never the page's tab.
  const shown = studio.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden]):not(.pulse-wallpaper-grid)') ?? studio
  ;(shown.querySelector<HTMLElement>('input:checked') ?? shown.querySelector<HTMLElement>('input, button') ?? studio.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]:not(.pulse-wallpaper-tab)'))?.focus({ preventScroll: true })
}

/**
 * The card in the Settings window over Twitch (src/windowFrame/SupporterFrame.tsx):
 * the card and Your look only. My Moments and the Account box stay on the
 * StreamPulse page, which `openPage` opens.
 */
export interface FramedSupporter { openPage: () => void }

/** Twitch reachable only if the worker says so; a dead worker still leaves a working button. */
const UNKNOWN_TWITCH: TwitchSignInStatus = { enabled: true, available: true, silentEligible: false, profile: null }

export function SupporterJourney({ onEntitlement, onShown, onSaleChange, look, twitchStage = TWITCH_SIGNIN_STAGE, children, publicCard, framed }: {
  /** The membership paid controls may act on: null while loading, or while a read has failed or the server is down. */
  onEntitlement?: (value: SupporterEntitlement | null) => void
  /** Whether the card is on sale, so Your look offers its choice for when Supporter starts on the same rule. */
  onSaleChange?: (onSale: boolean) => void
  /** The last confirmed membership on screen, kept through a failed refresh. Display only. */
  onShown?: (value: SupporterEntitlement | null) => void
  /** The paint the card wears; by default a Supporter's equipped one, or the sample. */
  look?: Omit<CardLook, 'perks'>
  /** Sign in with Twitch build stage; fixed at build time, a prop for tests only. */
  twitchStage?: TwitchSignInStage
  /** Your look: as a function it is handed the card to draw first, and whether this account state may turn on free looks. */
  children?: ReactNode | ((card: (stage: CardStage) => ReactNode, offerTrial: boolean) => ReactNode)
  /** The public card, drawn after Your look with what the membership card offers it. */
  publicCard?: (link: SeenInChatLink) => ReactNode
  /** Framed in the Settings window: no My Moments reads, no Account box. */
  framed?: FramedSupporter
} = {}) {
  const portalOrigin = usePortalOrigin()
  const banner = usePulseBanner()
  const wornWallpaper = wallpaperRecipe(usePulseWallpaper().key)
  const twitchOn = twitchStage !== 'off'
  const [account, setAccount] = useState<SupporterAccountState | null>(null)
  const [entitlement, setEntitlement] = useState<SupporterEntitlement | null>(null)
  // A quiet re-read that failed keeps the last membership on screen, marked
  // stale, instead of blanking the card; paid controls only see fresh values.
  const [stale, setStale] = useState(false)
  const [accountBusy, setAccountBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [notice, setNoticeState] = useState<{ text: string; at: NoticeAt }>({ text: '', at: 'card' })
  const setNotice = useCallback((text: string, at: NoticeAt = 'card') => setNoticeState({ text, at }), [])
  const [billing, setBilling] = useState<SupporterBillingState>({ state: 'idle' })
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  // "Confirm it's you": the portal asked for a Twitch check a click must start.
  const [confirmIdentity, setConfirmIdentity] = useState<NoticeAt | null>(null)
  // Sign out everywhere: the question, then (if the server asks) "Confirm it's you".
  const [everywhere, setEverywhere] = useState<'ask' | 'confirm_identity' | null>(null)
  const [everywhereBusy, setEverywhereBusy] = useState(false)
  // Your data (ACCOUNT_SELF_SERVICE_ENABLED): Download's "Confirm it's you",
  // Delete's typed confirm, or Check again after a delete with no answer.
  const [dataPanel, setDataPanel] = useState<'export_confirm' | 'delete' | 'delete_unknown' | null>(null)
  const [dataBusy, setDataBusy] = useState<'export' | 'delete' | 'check' | null>(null)
  const [deletePhrase, setDeletePhrase] = useState('')
  // The server sent these to the website: the row shows its link again.
  const [dataOnWebsite, setDataOnWebsite] = useState(false)
  const [devices, setDevices] = useState<SupporterDevicesState | null>(null)
  const [devicesBusy, setDevicesBusy] = useState(false)
  const [revokeDevice, setRevokeDevice] = useState<string | null>(null)
  const deviceRequest = useRef(0)
  const [payAction, setPayAction] = useState<'checkout' | 'portal' | 'check' | 'resume' | null>(null)
  const payBusy = payAction !== null
  const payInFlight = useRef(false)
  const [intent, setIntentState] = useState<Intent>(storedIntent)
  const setIntent = useCallback((value: Intent) => { storeIntent(value); setIntentState(value) }, [])
  const [watchUntil, setWatchUntil] = useState(0)
  const [twitch, setTwitch] = useState<TwitchSignInStatus | null>(null)
  const [signingIn, setSigningIn] = useState<TwitchSignInMode | null>(null)
  const signInFlight = useRef(false)
  const silentTried = useRef(false)
  const accountRequest = useRef(0)
  const accountInFlight = useRef(false)
  const entitlementRequest = useRef(0)
  const entitlementInFlight = useRef(false)
  const lastEntitlementRead = useRef(Number.NEGATIVE_INFINITY)
  // The membership on screen, for deciding whether a failed quiet read can keep it.
  const shown = useRef<SupporterEntitlement | null>(null)
  const lastAccount = useRef<SupporterAccountState | null>(null)
  // My Moments for the signed-in Twitch account: what follows it, and the
  // one-time ask to move this browser's saves. 'unavailable': the read failed.
  const [moments, setMoments] = useState<MyMomentsSnapshot | 'unavailable' | null>(null)
  const [moveAsk, setMoveAsk] = useState<{ otherAccountSeen: boolean } | null>(null)
  const momentsRequest = useRef(0)
  // "Not you?": one confirm before this browser forgets the account.
  const [notYou, setNotYou] = useState(false)
  // Focus moves after the next render, once the element it goes to is drawn.
  const [focusNext, setFocusNext] = useState<'not-you-heading' | 'not-you' | 'card-notice' | 'delete-phrase' | 'delete-open' | 'sign-out-ask' | 'sign-out' | null>(null)
  const notYouHeading = useRef<HTMLParagraphElement>(null)
  const notYouButton = useRef<HTMLButtonElement>(null)
  const cardNotice = useRef<HTMLParagraphElement>(null)
  const signOutAsk = useRef<HTMLParagraphElement>(null)
  const signOutButton = useRef<HTMLButtonElement>(null)
  const deletePhraseInput = useRef<HTMLInputElement>(null)
  const deleteOpenButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!focusNext) return
    ;({ 'not-you-heading': notYouHeading, 'not-you': notYouButton, 'card-notice': cardNotice, 'delete-phrase': deletePhraseInput, 'delete-open': deleteOpenButton, 'sign-out-ask': signOutAsk, 'sign-out': signOutButton })[focusNext].current?.focus()
    setFocusNext(null)
  }, [focusNext])

  // Paid controls act only on a membership the server answered: a read that
  // failed, or a server that is down or on another environment, pauses them as
  // a failed refresh does, rather than presenting a Supporter as someone who
  // has not joined. A server without Supporter (`not_deployed`) is an answer.
  const unanswered = entitlement?.state === 'error' || (entitlement?.state === 'unavailable' && entitlement.reason !== 'not_deployed')
  const usable = stale || unanswered ? null : entitlement
  useEffect(() => { onEntitlement?.(usable) }, [usable, onEntitlement])
  useEffect(() => { onShown?.(entitlement) }, [entitlement, onShown])

  /** `held`: answering the worker's change signal, from the read that wrote it, never a new network read. */
  const readEntitlement = useCallback(async (quiet: boolean, held = false) => {
    if (entitlementInFlight.current) return
    entitlementInFlight.current = true
    const id = ++entitlementRequest.current
    lastEntitlementRead.current = performance.now()
    if (!quiet) setChecking(true)
    try {
      const response: BackgroundResponse = await chrome.runtime.sendMessage(held ? { type: 'SUPPORTER_ENTITLEMENT', held: true } : { type: 'SUPPORTER_ENTITLEMENT' })
      if (id !== entitlementRequest.current) return
      if (!response || !('type' in response) || response.type !== 'SUPPORTER_ENTITLEMENT') throw new Error('worker unavailable')
      const next = response.entitlement
      if (quiet && shown.current?.state === 'ready' && (next.state === 'error' || (next.state === 'unavailable' && next.reason === 'temporarily_unavailable'))) {
        setStale(true)
      } else {
        shown.current = next
        setStale(false)
        setEntitlement(next)
      }
    } catch {
      if (id !== entitlementRequest.current) return
      if (quiet && shown.current?.state === 'ready') setStale(true)
      else {
        shown.current = { state: 'error' }
        setStale(false)
        setEntitlement({ state: 'error' })
      }
    } finally {
      if (id === entitlementRequest.current) { entitlementInFlight.current = false; setChecking(false) }
    }
  }, [])

  /** Show an account projection, explaining a connection that vanished without the user asking. */
  const showAccount = useCallback((received: SupporterAccountState, deliberate: boolean): SupporterAccountState => {
    // The worker forgets why it cleared a credential, so a connection that
    // vanished without the user asking (revoked elsewhere, or rejected by the
    // server) is explained here rather than silently becoming an offer.
    const previous = lastAccount.current?.state
    const vanished = (previous === 'linked' || previous === 'relink_required') && received.state === 'signed_out' && !deliberate
    const next: SupporterAccountState = vanished ? { state: 'relink_required' } : received
    if (next.state !== 'linked') { setConfirmIdentity(null); setEverywhere(null); setDataPanel(null); setDeletePhrase(''); setDataOnWebsite(false) }
    lastAccount.current = next
    setAccount(next)
    return next
  }, [])

  const run = useCallback(async (action: SupporterAccountAction, at: NoticeAt = 'card'): Promise<SupporterAccountState | null> => {
    if (accountInFlight.current) return null
    accountInFlight.current = true
    const id = ++accountRequest.current
    const background = action === 'poll' || action === 'status'
    if (!background) { setAccountBusy(true); setNotice('') }
    try {
      const response: BackgroundResponse = await chrome.runtime.sendMessage({ type: 'SUPPORTER_ACCOUNT', action })
      if (id !== accountRequest.current) return null
      if (!response || !('type' in response) || response.type !== 'SUPPORTER_ACCOUNT') throw new Error('Account worker unavailable')
      showAccount(response.account, action === 'disconnect' || action === 'cancel')
      if (action === 'disconnect' && response.account.state === 'error') {
        setNotice('Sign out did not finish cleanly; the server could not confirm it. Check the connection before trying again.', at)
      }
      return response.account
    } catch {
      if (id === accountRequest.current) {
        lastAccount.current = { state: 'error' }
        setAccount({ state: 'error' })
        if (action === 'disconnect') setNotice('Sign out could not be confirmed. Try again when the extension is available.', at)
      }
      return null
    } finally {
      if (id === accountRequest.current) { accountInFlight.current = false; setAccountBusy(false) }
    }
  }, [setNotice, showAccount])

  // Only the worker's billing wait is read here. Reads never create an
  // installation account or ask for an email restore.
  const readBilling = useCallback(async () => {
    try {
      const pay: BackgroundResponse = await chrome.runtime.sendMessage({ type: 'SUPPORTER_BILLING', action: 'status' })
      if (pay && 'type' in pay && pay.type === 'SUPPORTER_BILLING') setBilling(pay.billing)
    } catch { /* Older workers retain the existing journey. */ }
  }, [])

  const readTwitch = useCallback(async () => {
    if (!twitchOn) return
    try {
      const response = await chrome.runtime.sendMessage({ type: 'TWITCH_SIGN_IN', action: 'status' }) as TwitchSignInResponse | undefined
      if (!response || response.type !== 'TWITCH_SIGN_IN' || !response.status) throw new Error('worker unavailable')
      setTwitch(response.status)
    } catch { setTwitch(current => current ?? UNKNOWN_TWITCH) }
  }, [twitchOn])

  // Initial reads, and the worker's non-secret change signals. The worker
  // queues them in order, so who is signed in is asked before the membership
  // read, which can wait on the network for seconds.
  useEffect(() => {
    void run('status')
    void readTwitch()
    void readEntitlement(false)
    void readBilling()
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (ACCOUNT_REVISION_KEY in changes || 'backendUrl' in changes || 'localBackendOptIn' in changes) {
        // An old account's pending read must never restore access after a switch.
        entitlementRequest.current++
        entitlementInFlight.current = false
        shown.current = null
        setEntitlement(null)
        setStale(false)
        void run('status')
        void readTwitch()
        void readEntitlement(false)
        void readBilling()
        return
      }
      if (SUPPORTER_REVISION_KEY in changes) { void readEntitlement(true, true); void readBilling() }
    }
    const storage = globalThis.chrome?.storage?.onChanged
    storage?.addListener(changed)
    return () => {
      accountRequest.current++
      accountInFlight.current = false
      entitlementRequest.current++
      entitlementInFlight.current = false
      storage?.removeListener(changed)
    }
  }, [run, readEntitlement, readBilling, readTwitch])

  useEffect(() => {
    if (billing.state !== 'waiting' && billing.state !== 'confirming' || 'automaticPolling' in billing && billing.automaticPolling === false) return
    const timer = window.setTimeout(() => { void readBilling() }, 5_000)
    return () => window.clearTimeout(timer)
  }, [billing, readBilling])

  // A Retry-After pause re-renders once when it ends, to enable Try again.
  // Nothing is requested then: only the person's click asks the worker again.
  const [, setRetryElapsed] = useState(0)
  const retryAt = billing.state === 'try_later' ? billing.retryAt : null
  useEffect(() => {
    if (retryAt === null) return
    const timer = window.setTimeout(() => setRetryElapsed(count => count + 1), Math.min(2_147_483_647, Math.max(0, retryAt - Date.now()) + 250))
    return () => window.clearTimeout(timer)
  }, [retryAt])

  // Firefox builds have no device link (deviceLink.ts), so never a code to show.
  const pending = DEVICE_LINK_ENABLED && account?.state === 'pending' ? account : null
  const linked = account?.state === 'linked' ? account : null
  useEffect(() => { deviceRequest.current++; setDevices(null); setRevokeDevice(null); setConfirmDisconnect(false); setConfirmIdentity(null); setNotYou(false) }, [linked?.accountId])
  const status = entitlement?.state === 'ready' ? entitlement.status : null
  // The worker owns the link schedule and consumes approval when it is due.
  // This page only asks; reading while hidden is what lets an approval made in
  // the website tab finish before the user switches back.
  useEffect(() => {
    if (!pending || accountBusy) return
    const timer = window.setTimeout(() => { void run('poll') }, Math.max(5, pending.retryAfterSeconds) * 1000)
    return () => window.clearTimeout(timer)
  }, [pending, accountBusy, run])

  // After a purchase starts, or while a payment is pending, keep reading the
  // server projection on a bounded backoff while the page is visible.
  const watching = linked !== null && watchUntil > 0 && (status === null || status === 'none' || status === 'pending' || status === 'expired')
  const watchStep = useRef(0)
  const [watchTick, setWatchTick] = useState(0)
  useEffect(() => {
    if (status === 'pending' && linked) setWatchUntil(current => current > Date.now() ? current : Date.now() + MEMBERSHIP_WATCH_MS)
  }, [status, linked])
  useEffect(() => {
    if (!watching) { watchStep.current = 0; return }
    if (Date.now() >= watchUntil) { setWatchUntil(0); return }
    const delay = MEMBERSHIP_WATCH_DELAYS_MS[Math.min(watchStep.current, MEMBERSHIP_WATCH_DELAYS_MS.length - 1)]
    const timer = window.setTimeout(() => {
      watchStep.current++
      // Hidden pages skip the read but keep the schedule; focus reads at once.
      if (document.hidden) { setWatchTick(tick => tick + 1); return }
      void readEntitlement(true).finally(() => setWatchTick(tick => tick + 1))
    }, delay)
    return () => window.clearTimeout(timer)
  }, [watching, watchUntil, watchTick, readEntitlement])

  // Returning from the website or Stripe is the moment the user expects an update.
  useEffect(() => {
    const wake = () => {
      if (document.hidden) return
      void readBilling()
      if (account?.state === 'pending') void run('poll')
      if (performance.now() - lastEntitlementRead.current >= MEMBERSHIP_WAKE_DEBOUNCE_MS) void readEntitlement(true)
    }
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [account?.state, run, readEntitlement, readBilling])

  // A website checkout started from here: once it completes, keep watching for
  // the verified membership.
  useEffect(() => {
    if (linked && intent === 'purchase') setWatchUntil(current => current > Date.now() ? current : Date.now() + MEMBERSHIP_WATCH_MS)
  }, [linked, intent])
  useEffect(() => {
    if (status === 'active' || status === 'grace' || status === 'review') setWatchUntil(0)
    // The journey is complete: this view keeps its welcome, a reload does not.
    if (status === 'active' || status === 'grace') storeIntent(null)
  }, [status])

  async function signIn(mode: TwitchSignInMode, forceVerify = false, at: NoticeAt = 'card') {
    if (!twitchOn || signInFlight.current || accountInFlight.current) return
    signInFlight.current = true
    setSigningIn(mode)
    if (mode === 'interactive') setNotice('')
    try {
      const response = await chrome.runtime.sendMessage(forceVerify
        ? { type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive', forceVerify: true }
        : { type: 'TWITCH_SIGN_IN', action: 'sign_in', mode }) as TwitchSignInResponse | undefined
      if (!response || response.type !== 'TWITCH_SIGN_IN' || !response.status || !response.account) throw new Error('Account worker unavailable')
      setTwitch(response.status)
      // A different account replaces this one: forget the old membership first.
      const replaced = response.account.state !== 'linked' || response.account.accountId !== (lastAccount.current?.state === 'linked' ? lastAccount.current.accountId : null)
      if (replaced) {
        entitlementRequest.current++
        entitlementInFlight.current = false
        shown.current = null
        setEntitlement(null)
        setStale(false)
      }
      const next = showAccount(response.account, forceVerify)
      // A silent attempt that cannot finish just leaves the button; it never explains itself.
      if (mode === 'interactive') {
        const message = twitchOutcomeMessage(response.outcome, response.retryAfterSeconds)
        if (message) setNotice(message, at)
      }
      // Every reset is followed by a read: a sign-in that did not finish must
      // not leave membership unknown (the worker answers not_linked), or the
      // Your look controls stay on "Checking Supporter status…" until reload.
      if (replaced || next.state === 'linked') void readEntitlement(false)
      if (next.state === 'linked') void readBilling()
    } catch {
      if (mode === 'interactive') setNotice('Could not reach StreamPulse. Check your connection and try again.', at)
    } finally {
      signInFlight.current = false
      setSigningIn(null)
    }
  }

  // True first install only (the worker decides): one quiet attempt, no window.
  useEffect(() => {
    if (!twitchOn || silentTried.current || !twitch?.silentEligible || account?.state !== 'signed_out' || signingIn || accountBusy) return
    silentTried.current = true
    void signIn('silent')
  })

  /**
   * Your look is on from the first confirmed payment: the paint chosen before
   * paying, or Halo. The worker equips it once the server grants access, and
   * leaves an already-equipped paint alone.
   */
  async function defaultFinishChoice() {
    try {
      const saved: BackgroundResponse = await chrome.runtime.sendMessage({ type: 'SUPPORTER_FINISH_INTENT' })
      if (saved && 'type' in saved && saved.type === 'SUPPORTER_FINISH_INTENT' && saved.finish === null) await chrome.runtime.sendMessage({ type: 'SUPPORTER_FINISH_INTENT', finish: DEFAULT_FINISH })
    } catch { /* The paint stays a choice in the studio. */ }
  }

  /** Checkout through the worker's bearer, for a signed-in account only. */
  async function purchase() {
    if (!linked || !checkoutOpen || !twitchOn || !workerCheckout || payInFlight.current || accountInFlight.current) return
    payInFlight.current = true; setPayAction('checkout'); setNotice(''); setIntent('purchase')
    try {
      const response: BackgroundResponse = await chrome.runtime.sendMessage({ type: 'SUPPORTER_BILLING', action: 'checkout' })
      if (!response || !('type' in response) || response.type !== 'SUPPORTER_BILLING') { setBilling({ state: 'unavailable' }); return }
      const result = response.billing
      // An invited tester's email account checks out on the website instead.
      if (result.state === 'fallback') { openPortal(billingHref); setWatchUntil(Date.now() + MEMBERSHIP_WATCH_MS); return }
      if (result.state === 'sign_in_required') { setNotice(twitchOn ? 'Your sign-in ended on this browser. Continue with Twitch, then try again.' : 'This extension is no longer connected.'); await run('status'); return }
      if (result.state === 'step_up_required' || result.state === 'wrong_account') { setBilling({ state: 'error' }); return }
      setBilling(result)
      if (result.state === 'waiting') await defaultFinishChoice()
      // Nothing was started: no membership watch, and no automatic retry.
      if (result.state === 'try_later') return
      await run('status'); await readEntitlement(true)
      setWatchUntil(Date.now() + MEMBERSHIP_WATCH_MS)
    } catch { setBilling({ state: 'unavailable' }) }
    finally { payInFlight.current = false; setPayAction(null) }
  }

  /** Stripe's portal for this account: through the worker's bearer, or the website. */
  async function manage(at: NoticeAt, confirm = false) {
    if (payInFlight.current) return
    if (!workerBilling) { openPortal(billingHref); return }
    payInFlight.current = true; setPayAction('portal'); setNotice('', at)
    const failed = 'Could not open subscription management. Try again when the service is available.'
    try {
      const response: BackgroundResponse = await chrome.runtime.sendMessage({ type: 'SUPPORTER_BILLING', action: confirm ? 'portal_confirm' : 'portal' })
      if (!response || !('type' in response) || response.type !== 'SUPPORTER_BILLING') { setNotice(failed, at); return }
      const result = response.billing.state
      if (result === 'step_up_required' && twitchOn) { setConfirmIdentity(at); return }
      setConfirmIdentity(null)
      if (result === 'fallback') openPortal(billingHref)
      else if (result === 'wrong_account') setNotice(ACCOUNT_COPY.wrongAccount, at)
      else if (result === 'sign_in_required') { setNotice(twitchOn ? 'Your sign-in ended on this browser. Continue with Twitch, then try again.' : 'This extension is no longer connected.', at); void run('status') }
      else if (response.billing.state === 'try_later') setNotice(tryLaterCopy('portal', response.billing.retryAt), at)
      else if (result !== 'idle') setNotice(failed, at)
    } catch { setNotice(failed, at) }
    finally { payInFlight.current = false; setPayAction(null) }
  }

  /** Sign out always asks first: it removes this browser's signed-in watched history and notes. */
  function disconnect() {
    setEverywhere(null); setNotYou(false); setDataPanel(null)
    setConfirmDisconnect(true); setFocusNext('sign-out-ask')
  }

  /** "Not you?" asks first too: the next person on this browser must not see this account's saves. */
  function openNotYou() {
    setConfirmDisconnect(false); setEverywhere(null); setDataPanel(null); setNotice('', 'account')
    setNotYou(true); setFocusNext('not-you-heading')
  }

  async function confirmDisconnection() {
    setConfirmDisconnect(false); setIntent(null)
    // The outcome is reported where Sign out was pressed.
    await run('disconnect', signedInWithTwitch ? 'top' : 'account')
    await readBilling()
  }

  /**
   * Sign out everywhere (Twitch sign-in on): the worker posts revoke-all with
   * this device's bearer, handles a recent-auth refusal as Manage subscription
   * does, and after success forgets this device's sign-in with silent sign-in
   * kept off. Holding the account queue keeps a storage-triggered status read
   * from reporting the sign-out as an unexpected one.
   */
  async function signOutEverywhere(confirm = false) {
    if (accountInFlight.current || signInFlight.current || payInFlight.current) return
    accountInFlight.current = true
    const id = ++accountRequest.current
    setEverywhereBusy(true); setAccountBusy(true); setNotice('', 'account')
    const notAvailable = 'Sign out everywhere isn’t available yet. Nothing was signed out. Sign out here still ends this extension’s access.'
    try {
      const response = await chrome.runtime.sendMessage(confirm
        ? { type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere', confirm: true }
        : { type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere' }) as TwitchSignInResponse | undefined
      if (!response || response.type !== 'TWITCH_SIGN_IN' || !response.status || !response.account || !response.everywhere) throw new Error('Account worker unavailable')
      setTwitch(response.status)
      const result = response.everywhere
      if (result === 'signed_out_everywhere') {
        setEverywhere(null); setIntent(null)
        entitlementRequest.current++
        entitlementInFlight.current = false
        shown.current = null
        setEntitlement(null)
        setStale(false)
        showAccount(response.account, true)
        setNotice('You’re signed out everywhere. Every browser and extension that was signed in to this account has to sign in again. Nothing was deleted from your account, and your subscription is unchanged. This browser removed its signed-in watched history and notes.', 'account')
        void readEntitlement(false)
        void readBilling()
        return
      }
      if (result === 'step_up_required') { showAccount(response.account, false); setEverywhere('confirm_identity'); return }
      setEverywhere(null)
      showAccount(response.account, false)
      setNotice(result === 'wrong_account' ? 'Twitch confirmed a different Twitch account than the one signed in here. Nothing was signed out.'
        : result === 'sign_in_required' ? 'Your sign-in ended on this browser. Continue with Twitch, then try again.'
        : result === 'not_available' || result === 'disabled' ? notAvailable
        : result === 'try_later' ? `Too many attempts. ${tryAgainCopy(response.retryAfterSeconds, 'Wait a few minutes, then try again.')}`
        : result === 'busy' ? 'A Twitch sign-in is already open. Finish or close it, then try again. Nothing was signed out.'
        : result === 'step_up_failed' ? 'The Twitch check didn’t finish, so nothing was signed out. Try again.'
        : result === 'unavailable' ? 'Sign out everywhere couldn’t be confirmed. Account services are unavailable right now. Please try again later.'
        // Only a request that never reached the service points at the connection.
        : 'Sign out everywhere couldn’t be confirmed. Check your connection and try again.', 'account')
    } catch { setNotice('Sign out everywhere couldn’t be confirmed. Reload this page, then try again.', 'account') }
    finally {
      if (id === accountRequest.current) { accountInFlight.current = false; setAccountBusy(false) }
      setEverywhereBusy(false)
    }
  }

  /**
   * Download (ACCOUNT_SELF_SERVICE_ENABLED): the worker reads the export with
   * this device's bearer, tries a quiet Twitch check if the server asks for a
   * recent one, and hands the document here to save. `confirm`: the click
   * that opens the Twitch window after the quiet check could not finish.
   */
  async function downloadData(confirm = false) {
    if (accountInFlight.current || signInFlight.current || payInFlight.current) return
    accountInFlight.current = true
    const id = ++accountRequest.current
    setDataBusy('export'); setAccountBusy(true); setNotice('', 'account')
    try {
      const response = await chrome.runtime.sendMessage(confirm
        ? { type: 'TWITCH_SIGN_IN', action: 'export_account', confirm: true }
        : { type: 'TWITCH_SIGN_IN', action: 'export_account' }) as TwitchSignInResponse | undefined
      if (!response || response.type !== 'TWITCH_SIGN_IN' || !response.status || !response.account || !response.accountExport) throw new Error('Account worker unavailable')
      setTwitch(response.status)
      showAccount(response.account, false)
      const result = response.accountExport
      if (result === 'step_up_required' && !confirm) { setDataPanel('export_confirm'); return }
      setDataPanel(null)
      if (result === 'exported' && response.exportData) { setNotice(ACCOUNT_COPY.downloaded(saveAccountExport(response.exportData)), 'account'); return }
      if (DATA_ON_WEBSITE.has(result)) setDataOnWebsite(true)
      setNotice(exportOutcomeCopy(result === 'exported' ? 'unavailable' : result, response.retryAfterSeconds), 'account')
    } catch { setNotice('The download couldn’t be made. Reload this page, then try again.', 'account') }
    finally {
      if (id === accountRequest.current) { accountInFlight.current = false; setAccountBusy(false) }
      setDataBusy(null)
    }
  }

  function openDelete() {
    setConfirmDisconnect(false); setNotYou(false); setEverywhere(null); setNotice('', 'account')
    setDeletePhrase(''); setDataPanel('delete'); setFocusNext('delete-phrase')
  }

  /**
   * Delete (ACCOUNT_SELF_SERVICE_ENABLED), after the typed phrase: the worker
   * always opens the Twitch window for a delete-purpose check, then deletes
   * and forgets this browser's sign-in. `check`: Check again, when the delete
   * was sent but its answer was lost.
   */
  async function deleteData(check = false) {
    if (accountInFlight.current || signInFlight.current || payInFlight.current) return
    if (!check && deletePhrase.trim().toLowerCase() !== ACCOUNT_DELETE_PHRASE) return
    accountInFlight.current = true
    const id = ++accountRequest.current
    setDataBusy(check ? 'check' : 'delete'); setAccountBusy(true); setNotice('', 'account')
    try {
      const response = await chrome.runtime.sendMessage(check
        ? { type: 'TWITCH_SIGN_IN', action: 'delete_account_check' }
        : { type: 'TWITCH_SIGN_IN', action: 'delete_account', confirm: ACCOUNT_DELETE_PHRASE }) as TwitchSignInResponse | undefined
      if (!response || response.type !== 'TWITCH_SIGN_IN' || !response.status || !response.account || !response.accountDelete) throw new Error('Account worker unavailable')
      setTwitch(response.status)
      const result = response.accountDelete
      setDeletePhrase('')
      if (result === 'deleted') {
        setDataPanel(null); setIntent(null)
        entitlementRequest.current++
        entitlementInFlight.current = false
        shown.current = null
        setEntitlement(null)
        setStale(false)
        showAccount(response.account, true)
        setNotice(response.accountDeleteInferred ? ACCOUNT_COPY.deletedInferred : ACCOUNT_COPY.deleted, 'account')
        void readEntitlement(false)
        void readBilling()
        return
      }
      showAccount(response.account, false)
      setDataPanel(result === 'unknown' ? 'delete_unknown' : null)
      if (DATA_ON_WEBSITE.has(result)) setDataOnWebsite(true)
      setNotice(deleteOutcomeCopy(result, response.retryAfterSeconds), 'account')
    } catch { setNotice(check ? `${ACCOUNT_COPY.deleteUnknown} Reload this page, then check again.` : 'The delete couldn’t be confirmed. Reload this page, then check whether you’re still signed in.', 'account') }
    finally {
      if (id === accountRequest.current) { accountInFlight.current = false; setAccountBusy(false) }
      setDataBusy(null)
    }
  }

  function openBilling() {
    setIntent('purchase')
    setWatchUntil(Date.now() + MEMBERSHIP_WATCH_MS)
  }

  async function checkAgain() {
    if (!linked) await run('status')
    await readEntitlement(false)
  }
  async function checkPayment() {
    if (payInFlight.current) return
    payInFlight.current = true; setPayAction('check')
    try {
      const response: BackgroundResponse = await chrome.runtime.sendMessage({ type: 'SUPPORTER_BILLING', action: 'check' })
      if (response && 'type' in response && response.type === 'SUPPORTER_BILLING') setBilling(response.billing)
      await run('status'); await readEntitlement(false)
    } finally { payInFlight.current = false; setPayAction(null) }
  }
  async function resumeCheckout() {
    if (payInFlight.current) return
    payInFlight.current = true; setPayAction('resume')
    try {
      await chrome.runtime.sendMessage({ type: 'SUPPORTER_BILLING', action: 'resume' })
      await readBilling()
    } catch { setNotice('Could not reopen Stripe. Check status before trying another payment.') }
    finally { payInFlight.current = false; setPayAction(null) }
  }
  async function listDevices(cursor?: string) {
    if (devicesBusy) return
    setDevicesBusy(true)
    const request = ++deviceRequest.current
    try {
      const response: BackgroundResponse = await chrome.runtime.sendMessage({ type: 'SUPPORTER_DEVICES', action: 'list', ...(cursor ? { cursor } : {}) })
      if (request === deviceRequest.current) setDevices(response && 'type' in response && response.type === 'SUPPORTER_DEVICES' ? response.devices : { state: 'error' })
    } catch { if (request === deviceRequest.current) setDevices({ state: 'error' }) }
    finally { setDevicesBusy(false) }
  }
  async function confirmRevokeDevice(deviceId: string) {
    if (devicesBusy) return
    setDevicesBusy(true)
    try {
      const response: BackgroundResponse = await chrome.runtime.sendMessage({ type: 'SUPPORTER_DEVICES', action: 'revoke', deviceId })
      if (response && 'type' in response && response.type === 'SUPPORTER_DEVICES' && response.devices.state === 'revoked') {
        setDevices(null); setNotice('That extension’s connection was revoked.', 'account'); setRevokeDevice(null)
      } else setNotice('Could not revoke that connection. Try again when the service is available.', 'account')
    } catch { setNotice('Could not revoke that connection. Try again when the service is available.', 'account') }
    finally { setDevicesBusy(false) }
  }

  const billingHref = productLink('billing', portalOrigin)
  const isSupporter = status === 'active' || status === 'grace'
  const checkoutOpen = !stale && !unanswered && entitlement?.state === 'ready' && entitlement.checkoutEnabled === true
  const accountKind = entitlement?.state === 'ready' ? entitlement.accountKind : undefined
  // Billing through the worker's bearer: any known account with Twitch sign-in
  // on, and installation accounts. Everyone else manages billing on the
  // website. Purchase is only ever offered on sale, which needs a Twitch
  // account, so the worker starts checkout for any account kind it names; an
  // older server that names none sends the purchase to the website.
  const workerBilling = accountKind === 'installation' || twitchOn && accountKind !== undefined
  const workerCheckout = accountKind !== undefined && accountKind !== 'installation'
  const accessDate = entitlement?.state === 'ready' ? shortDate(entitlement.accessUntil, false) : null
  const renewal = renewalLine(entitlement)
  const lookLabel = entitlement?.state === 'ready' && entitlement.cosmetics?.enabled ? SUPPORTER_FINISH_OPTIONS.find(option => option.id === entitlement.cosmetics?.finish)?.label ?? null : null
  const periods = entitlement?.state === 'ready' ? entitlement.supportPeriods : 0
  const unlinked = account !== null && (account.state === 'signed_out' || account.state === 'denied' || account.state === 'expired' || account.state === 'relink_required')
  const linkingNotDeployed = account?.state === 'unavailable' && account.reason === 'not_deployed' && !account.linked
  const accountDown = (account?.state === 'unavailable' && !account.linked && account.reason === 'temporarily_unavailable') || (account?.state === 'error' && !account.revocationPending)
  const renewalWaiting = account?.state === 'unavailable' && account.linked === true
  const revocationPending = account?.state === 'error' && account.revocationPending === true
  const twitchStatus = twitch ?? (twitchOn ? null : UNKNOWN_TWITCH)
  const twitchWindow = twitchOn && twitchStatus?.available !== false
  const profile = linked && twitchStatus?.profile ? twitchStatus.profile : null
  // How this extension signed in is known from the worker's own marker, so it
  // holds after a browser restart drops the session-only profile and while
  // the membership read is unavailable.
  const signedInWithTwitch = linked !== null && (linked.twitch === true || accountKind === 'twitch' || profile !== null)
  // Until the worker answers the Twitch status, a connection's kind is not known yet.
  const identityPending = twitchOn && linked !== null && twitch === null
  // Sign out everywhere needs this device's Twitch check, so it is offered only
  // to a Twitch sign-in where the Twitch window can open.
  const everywhereOffered = twitchOn && signedInWithTwitch && twitchWindow
  // Download and delete here need the same Twitch check, so the same offer,
  // behind the build switch until the backend routes are live.
  const dataOffered = ACCOUNT_SELF_SERVICE_ENABLED && everywhereOffered && !dataOnWebsite
  const deleteReady = deletePhrase.trim().toLowerCase() === ACCOUNT_DELETE_PHRASE

  // Signed in with Twitch: read what follows the account, and whether to ask
  // once about this browser's saves. Nothing moves here; FirstSignInMove asks.
  const momentsAccount = !framed && twitchOn && signedInWithTwitch && linked ? linked.accountId : null
  const readMoments = useCallback(async () => {
    const id = momentsRequest.current
    let snapshot: MyMomentsSnapshot | 'unavailable' = 'unavailable'
    try {
      const reply = await chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'load' }) as { type?: string; snapshot?: MyMomentsSnapshot } | undefined
      if (reply?.type === 'MY_MOMENTS' && reply.snapshot?.production) snapshot = reply.snapshot
    } catch { /* The rows say what follows, without the counts. */ }
    if (id === momentsRequest.current) setMoments(snapshot)
  }, [])
  useEffect(() => {
    const id = ++momentsRequest.current
    setMoments(null); setMoveAsk(null)
    if (!momentsAccount) return
    void readMoments()
    void (async () => {
      try {
        const reply = await chrome.runtime.sendMessage({ type: 'MY_MOMENTS', action: 'first-sign-in' }) as BackgroundResponse | undefined
        if (id === momentsRequest.current && reply && 'type' in reply && reply.type === 'MY_MOMENTS_FIRST_SIGN_IN' && reply.ask) setMoveAsk({ otherAccountSeen: reply.otherAccountSeen })
      } catch { /* Not asked: the saves stay here, and My Moments offers the move. */ }
    })()
    return () => { momentsRequest.current++ }
  }, [momentsAccount, readMoments])
  const snapshot = moments !== null && moments !== 'unavailable' ? moments : null
  // Only a browser with saves of its own, and an account whose saves loaded, is asked.
  const moveSaves = moveAsk && snapshot?.bookmarksAvailable ? snapshot.deviceBookmarks.length : 0
  const historyState = snapshot?.historySync?.state
  const followsHistory = historyState === 'on' || historyState === 'off' ? historyState : 'unavailable'
  const notYouName = profile?.displayName ?? 'this account'

  const continueWithTwitch = (key?: string, at: NoticeAt = 'card') => (
    <SupporterActionButton key={key} className="pulse-twitch-signin" data-twitch-signin="true" type="button" disabled={accountBusy || payBusy || signingIn !== null || (twitchOn && twitch === null)} aria-busy={signingIn === 'interactive' ? true : undefined} onClick={() => void signIn('interactive', false, at)}>
      <TwitchGlitch />{signingIn === 'interactive' ? ACCOUNT_COPY.openingTwitch : ACCOUNT_COPY.continueWithTwitch}
    </SupporterActionButton>
  )
  // Stripe has one door per state: through the worker's bearer for this
  // account, or the website. Never disabled while it works: a disabled button
  // drops keyboard focus to the page, and manage() ignores a second press.
  const viaWorker = linked !== null && workerBilling && entitlement?.state === 'ready'
  const stripeDoor = (label: string, className = 'pulse-journey-primary', action = 'billing') => viaWorker
    ? <SupporterActionButton key="stripe" className={className} type="button" disabled={payBusy} aria-busy={payAction === 'portal' || undefined} onClick={() => void manage('card')}>{label} <span className="pulse-supporter-ext" aria-hidden="true">↗</span></SupporterActionButton>
    : <a key="stripe" className={className} data-supporter-action={action} href={billingHref} target="_blank" rel="noopener noreferrer">{label} <span className="pulse-supporter-ext" aria-hidden="true">↗</span></a>

  // On sale only when the server says checkout is open, this build has Twitch
  // sign-in, and the purchase lands on a Twitch account: a signed-out visitor
  // continues with Twitch first, and any other account (an installation or an
  // email account) is never on sale. An unknown answer is never on sale.
  const onSale = checkoutOpen && twitchOn && (linked === null || signedInWithTwitch)
  useEffect(() => { onSaleChange?.(onSale) }, [onSale, onSaleChange])
  // Where nothing can be bought (a signed-out visitor, a build without Twitch
  // sign-in, an account that is not a Twitch account), a service the card
  // cannot reach reads as the not-on-sale card, not as an error to retry.
  const offerOnly = !twitchOn || !signedInWithTwitch
  // The card has two control styles: one filled violet button at most, and text links.
  const link = 'pulse-journey-inline-link'
  // The signed-out offer's one button: Twitch sign-in comes first, so a purchase always lands on an account.
  const offerSignIn = (
    <SupporterActionButton className="pulse-journey-primary" data-twitch-signin="true" type="button" disabled={accountBusy || payBusy || signingIn !== null || twitch === null} aria-busy={signingIn === 'interactive' ? true : undefined} onClick={() => void signIn('interactive')}>
      {signingIn === 'interactive' ? ACCOUNT_COPY.openingTwitch : ACCOUNT_COPY.continueWithTwitch}
    </SupporterActionButton>
  )
  const buyButton = (label: string = ACCOUNT_COPY.becomeSupporter) => <SupporterActionButton aria-busy={payAction === 'checkout' || undefined} className="pulse-journey-primary" type="button" disabled={payBusy} onClick={() => void purchase()}>{payBusy ? 'Preparing checkout…' : label}</SupporterActionButton>
  // The fine line names the account a purchase goes to.
  const signedInTerms = ACCOUNT_COPY.signedInTerms(profile ? `Signed in as ${profile.displayName}.` : signedInWithTwitch ? 'Signed in with Twitch.' : 'Signed in.')
  // A member reads what they have on, then billing; never a filled button.
  const onNow = [wornWallpaper?.name, lookLabel ? `${lookLabel} title` : null, banner.value.mode === 'off' ? null : 'Header light'].filter(Boolean)
  const onNowText = onNow.length ? onNow.join(' · ') : 'No look on yet'
  const memberRows = <>
    {banner.ready ? <div className="pulse-supporter-rowline" data-journey-have>
      <p className="pulse-supporter-rowline-key">{ACCOUNT_COPY.onNow}</p>
      <p className="pulse-supporter-line"><span>{onNowText}</span><SupporterActionButton className={link} type="button" onClick={showLooks}>{ACCOUNT_COPY.change}</SupporterActionButton></p>
    </div> : null}
    <div className="pulse-supporter-rowline" data-journey-billing>
      <p className="pulse-supporter-line">{stripeDoor(ACCOUNT_COPY.billing, link)}{renewal ? <span data-journey-renewal={renewal.kind}>{renewal.text}</span> : null}</p>
    </div>
  </>

  let state: string
  // Which of offer A's four states the card is in; other states are the journey's own.
  let offerState: 'not-on-sale' | 'on-sale-signed-out' | 'on-sale-signed-in' | 'member' | 'grace' | undefined
  let title: string | null = null
  let body: ReactNode = null
  let rows: ReactNode = null
  let primary: ReactNode = null
  let links: ReactNode[] = []
  // The price and its terms, once, small, under the button.
  let price = false
  let fine: string | null = null

  if (!account) {
    state = 'loading'
    title = 'Checking Supporter status…'
  } else if (revocationPending) {
    state = 'revocation-pending'
    title = 'Account access is stopped on this extension'
    // Sign out is the Account box's, so the framed card sends it to the page.
    body = <p className="pulse-supporter-detail">The server has not confirmed the sign out yet. {framed ? 'Retry it on the StreamPulse page.' : 'Retry when you are connected.'}</p>
    primary = framed
      ? <SupporterActionButton className="pulse-journey-primary" type="button" onClick={framed.openPage}>Open the StreamPulse page<ButtonIcon to="away" /></SupporterActionButton>
      : <SupporterActionButton aria-busy={accountBusy || undefined} className="pulse-journey-primary" type="button" disabled={accountBusy} onClick={() => void run('disconnect')}>Retry sign out</SupporterActionButton>
  } else if ((linkingNotDeployed || accountDown) && (status === null || status === 'none')) {
    // Neither is a signed-in account and no membership is known, so the card
    // is the not-on-sale offer; the Account card below says when the
    // connection is unavailable.
    state = linkingNotDeployed ? 'not-deployed' : 'account-unavailable'
    offerState = 'not-on-sale'
  } else if (linkingNotDeployed) {
    // A known membership never reads "not on sale", as for membership-unknown below.
    state = 'not-deployed'
    title = 'Supporter is not available yet'
    body = <p className="pulse-supporter-detail">Account sign-in is not available on the server yet. Your free tools still work.</p>
  } else if (accountDown) {
    // A member whose account service fails keeps the retry, never "not on sale".
    state = 'account-unavailable'
    title = 'Account service unavailable'
    body = <p className="pulse-supporter-detail">The account service could not be reached. Your free tools still work; check again in a moment.</p>
    primary = <SupporterActionButton aria-busy={accountBusy || checking || undefined} className="pulse-journey-primary" type="button" disabled={accountBusy || checking} onClick={() => void checkAgain()}>Check again</SupporterActionButton>
  } else if (signingIn === 'silent') {
    state = 'twitch-checking'
    title = 'Checking for an earlier Twitch sign-in…'
  } else if (pending) {
    state = 'link-pending'
    title = 'Finish on streampulse.stream'
    body = <>
      <p>Sign in and approve this extension in the tab that opened. This page updates by itself.</p>
      <p className="pulse-supporter-detail">If the website asks for a code, it is <span className="pulse-account-link-code">{pending.code}</span>. It expires at {new Date(pending.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</p>
    </>
    primary = <a className="pulse-journey-primary" href={deviceLinkWithCode(pending.code, portalOrigin)} target="_blank" rel="noopener noreferrer">Reopen streampulse.stream</a>
    // The website link started on the StreamPulse page, so the framed card cancels it there too.
    links = [framed
      ? <SupporterActionButton key="cancel" className={link} type="button" onClick={framed.openPage}>Cancel on the StreamPulse page<ButtonIcon to="away" /></SupporterActionButton>
      : <SupporterActionButton aria-busy={accountBusy || undefined} key="cancel" className={link} type="button" disabled={accountBusy} onClick={() => { setIntent(null); void run('cancel') }}>{t('Cancel')}</SupporterActionButton>]
  } else if (unlinked) {
    state = 'signed-out'
    const why = signedOutNotice(account.state, twitchOn)
    const whyLine = why ? <p className="pulse-journey-notice">{why}</p> : null
    if (onSale) {
      offerState = 'on-sale-signed-out'
      price = true
      fine = ACCOUNT_COPY.signedOutTerms
      body = <>{whyLine}{twitchWindow ? null : <p className="pulse-supporter-detail">This browser cannot open the Twitch sign-in window.</p>}</>
      primary = twitchWindow ? offerSignIn : null
    } else {
      // Sign-in stays above the appearance controls; the card stays only to say why this browser was signed out.
      offerState = 'not-on-sale'
      body = whyLine
    }
  } else if (renewalWaiting) {
    state = 'connection-waiting'
    title = 'Signed in, but the account service is unavailable'
    body = <p className="pulse-supporter-detail">This extension is still signed in. Your free tools still work; check again in a moment.</p>
    primary = <SupporterActionButton aria-busy={accountBusy || checking || undefined} className="pulse-journey-primary" type="button" disabled={accountBusy || checking} onClick={() => void checkAgain()}>Check again</SupporterActionButton>
  } else if (!entitlement || entitlement.state === 'not_linked') {
    state = 'membership-loading'
    title = 'Checking Supporter status…'
  } else if (stale || entitlement.state === 'unavailable' || entitlement.state === 'error') {
    state = 'membership-unknown'
    if (offerOnly && (status === null || status === 'none')) {
      // Nothing can be bought here, so the card is the not-on-sale offer. A
      // last confirmed membership keeps the error below: a member never reads
      // "not on sale".
      offerState = 'not-on-sale'
    } else {
      title = entitlement.state === 'error' ? "We couldn't check your Supporter status" : 'Supporter status unavailable'
      body = <p className="pulse-supporter-detail">{entitlement.state === 'unavailable' ? `${UNAVAILABLE_COPY[entitlement.reason]} ` : ''}Your free tools still work.</p>
      primary = <SupporterActionButton aria-busy={checking || undefined} className="pulse-journey-primary" type="button" disabled={checking} onClick={() => void checkAgain()}>{checking ? 'Checking…' : 'Check again'}</SupporterActionButton>
    }
  } else if (status === 'none') {
    if (!onSale) {
      // Focus and visibility re-read membership, so the offer appears by itself when sales open.
      state = 'checkout-closed'
      offerState = 'not-on-sale'
    } else if (workerCheckout) {
      state = 'offer'
      offerState = 'on-sale-signed-in'
      price = true
      fine = signedInTerms
      primary = buyButton()
    } else if (intent === 'purchase') {
      state = 'purchase-continuing'
      title = 'Complete your purchase on streampulse.stream'
      body = <p>Supporter turns on here by itself after Stripe confirms your payment.</p>
      primary = <a className="pulse-journey-primary" data-supporter-action="billing" href={billingHref} target="_blank" rel="noopener noreferrer" onClick={openBilling}>Return to checkout</a>
    } else {
      // An invited tester's connected account: checkout stays on the website.
      state = 'offer'
      offerState = 'on-sale-signed-in'
      price = true
      fine = signedInTerms
      primary = <a className="pulse-journey-primary" data-supporter-action="billing" href={billingHref} target="_blank" rel="noopener noreferrer" onClick={openBilling}>Continue to checkout</a>
    }
  } else if (status === 'pending') {
    state = 'payment-pending'
    title = 'Confirming your payment'
    body = <p>Stripe is still confirming your payment. Supporter turns on by itself. Don't pay again.</p>
    primary = workerBilling
      ? <SupporterActionButton aria-busy={payAction === 'check' || undefined} className="pulse-journey-primary" type="button" disabled={payBusy} onClick={() => void checkPayment()}>Check payment status</SupporterActionButton>
      : <a className="pulse-journey-primary" data-supporter-action="billing" href={billingHref} target="_blank" rel="noopener noreferrer">View payment status</a>
  } else if (status === 'active') {
    // A member has nothing to buy: what they have on, and billing as a link.
    state = 'active'
    offerState = 'member'
    // Right after paying, the look is already on: the worker equips the paint
    // chosen before paying, or Halo.
    if (intent === 'purchase') body = <p data-journey-welcome>{lookLabel ? `You're a Supporter. Your ${lookLabel.toLowerCase()} title and your crest are on. Pick a picture below.` : "You're a Supporter. Pick a picture below to turn your look on."}</p>
    rows = memberRows
  } else if (status === 'grace') {
    state = 'grace'
    // A failed payment needs an action, so grace keeps one filled button.
    offerState = 'grace'
    title = "Your last payment didn't go through."
    body = <p>{accessDate ? `Supporter stays on until ${accessDate}.` : 'Supporter stays on while Stripe retries the payment.'}</p>
    primary = stripeDoor('Fix payment')
  } else if (status === 'expired') {
    state = 'expired'
    title = accessDate ? `Supporter ended ${accessDate}` : 'Supporter ended'
    body = <p>Your look is kept for when you come back.</p>
    // Rejoin only while on sale; an account that cannot check out here is
    // never sent to the website's own account. Receipts stay one link away.
    if (onSale && (!viaWorker || workerCheckout)) {
      price = true
      fine = signedInTerms
      primary = viaWorker ? buyButton('Rejoin') : <a className="pulse-journey-primary" data-supporter-action="billing" href={billingHref} target="_blank" rel="noopener noreferrer" onClick={openBilling}>Rejoin</a>
    }
    links = [stripeDoor(ACCOUNT_COPY.billing, link)]
  } else {
    state = 'review'
    title = 'Membership needs review'
    body = <p className="pulse-supporter-detail">Something about a payment needs checking, for example an open dispute. Nothing is lost; support can help.</p>
    primary = stripeDoor(viaWorker ? ACCOUNT_COPY.manageOnStripe : 'Review membership')
  }

  // Worker-owned uncertainty always outranks the offer, including after settings
  // closes or reloads. A failed return page is never evidence of payment.
  if (!isSupporter && billing.state !== 'idle' && billing.state !== 'fallback') {
    price = false; fine = null; primary = null; links = []; title = null; offerState = undefined
    if (billing.state === 'active') {
      state = 'membership-loading'; title = 'Checking Supporter status…'
      body = <p>Check your current membership before starting another payment. Your free tools still work.</p>
      primary = <SupporterActionButton aria-busy={checking || undefined} className="pulse-journey-primary" type="button" disabled={checking} onClick={() => void checkAgain().then(readBilling)}>Check again</SupporterActionButton>
    } else if (billing.state === 'waiting') {
      state = 'stripe-open'; title = 'Stripe checkout is open'
      body = <p>Complete payment in the Stripe tab. {billing.automaticPolling === false ? 'Automatic checks have paused. Check payment status when you return.' : 'This extension updates by itself; you do not need to refresh.'}</p>
      primary = <SupporterActionButton className="pulse-journey-primary" type="button" disabled={payBusy} aria-busy={payAction === 'resume' || undefined} onClick={() => void resumeCheckout()}>Return to Stripe checkout</SupporterActionButton>
      if (billing.automaticPolling === false) links = [<SupporterActionButton aria-busy={payAction === 'check' || undefined} key="check" className={link} type="button" disabled={payBusy} onClick={() => void checkPayment()}>Check payment status</SupporterActionButton>]
    }
    else if (billing.state === 'checkout_not_opened') {
      state = 'checkout-not-opened'
      title = 'Checkout didn\'t open. Nothing was charged.'
      body = null
      primary = <SupporterActionButton className="pulse-journey-primary" type="button" disabled={payBusy || accountBusy || checking} aria-busy={payAction === 'checkout' || checking || undefined} onClick={() => void (linked && onSale && workerCheckout ? purchase() : checkAgain().then(readBilling))}>{t('Try again')}</SupporterActionButton>
    }
    else if (billing.state === 'confirming' || billing.state === 'still_confirming') {
      state = billing.state === 'confirming' ? 'payment-pending' : 'still-confirming'
      title = billing.state === 'confirming' ? 'Confirming your payment' : 'Still confirming your payment'
      body = <p>Your payment status is not confirmed yet. Do not pay again. {billing.state === 'still_confirming' ? 'Check status when you return, or contact support if it stays unresolved.' : 'Supporter turns on here after the server confirms it.'}</p>
      primary = <SupporterActionButton aria-busy={payAction === 'check' || undefined} className="pulse-journey-primary" type="button" disabled={payBusy} onClick={() => void checkPayment()}>Check payment status</SupporterActionButton>
    } else if (billing.state === 'closed' || (billing.state === 'expired' && entitlement?.state === 'ready' && !onSale)) { state = 'checkout-closed'; offerState = 'not-on-sale' }
    else if (billing.state === 'expired') { state = 'checkout-expired'; title = 'Checkout expired'; body = <p>The checkout session ended before completion. Check availability before starting again.</p>; primary = linked && onSale && workerCheckout ? buyButton('Start checkout again') : <SupporterActionButton aria-busy={checking || undefined} className="pulse-journey-primary" type="button" disabled={checking} onClick={() => void checkAgain().then(readBilling)}>Check again</SupporterActionButton> }
    else if (billing.state === 'review') { state = 'review'; title = 'Membership needs review'; body = <p>A payment needs checking. Do not pay again; contact support for help.</p>; primary = <a className="pulse-journey-primary" href={POLICY_LINKS.support} target="_blank" rel="noopener noreferrer">Contact support</a> }
    else if (billing.state === 'reconnect_required') {
      // A payment from an earlier sign-in. Never offered as a reason to pay
      // again: the same account resolves it.
      state = 'previous-payment-unresolved'; title = 'A payment from an earlier sign-in is unresolved'
      body = <p>{twitchOn
        ? 'A payment started before this extension was signed out is still unresolved. Do not pay again. Continue with Twitch with the same Twitch account to check it, or contact support.'
        : 'A payment started before this extension was disconnected is still unresolved. Do not pay again; contact support for help.'} Signing out does not prove the payment failed.</p>
      const viaTwitch = twitchOn && unlinked && twitchWindow
      const support = <a key="help" className={viaTwitch ? link : 'pulse-journey-primary'} href={POLICY_LINKS.support} target="_blank" rel="noopener noreferrer">Contact support</a>
      if (viaTwitch) { primary = offerSignIn; links = [support] } else primary = support
      if (linked) links.push(<SupporterActionButton aria-busy={payAction === 'check' || undefined} key="check" className={link} type="button" disabled={payBusy} onClick={() => void checkPayment()}>Check payment status</SupporterActionButton>)
    } else if (billing.state === 'try_later') {
      const waiting = billing.retryAt > Date.now()
      state = 'try-later'; title = 'Checkout is paused for a moment'
      body = <p>{tryLaterCopy('checkout', billing.retryAt)} Your free tools still work.</p>
      primary = <SupporterActionButton aria-busy={payAction === 'checkout' || undefined} className="pulse-journey-primary" type="button" disabled={payBusy || waiting || !onSale || !workerCheckout} onClick={() => { setBilling({ state: 'idle' }); void purchase() }}>{waiting ? `Try again after ${retryWaitCopy(billing.retryAt).at}` : 'Try again'}</SupporterActionButton>
    } else { state = 'billing-unavailable'; title = 'Checkout is unavailable'; body = <p>The service could not prepare checkout. Your free tools still work.</p>; primary = <SupporterActionButton aria-busy={checking || undefined} className="pulse-journey-primary" type="button" disabled={payBusy} onClick={() => { setBilling({ state: 'idle' }); void checkAgain() }}>{t('Try again')}</SupporterActionButton> }
  }
  // The portal asked for a Twitch check from the last 10 minutes: a click
  // opens the Twitch window, then the portal is tried once more.
  if (linked && confirmIdentity) {
    state = 'confirm-identity'; title = ACCOUNT_COPY.confirmHeading; price = false; fine = null; rows = null
    body = <p>{ACCOUNT_COPY.confirmBody}</p>
    primary = <SupporterActionButton className="pulse-journey-primary" type="button" disabled={payBusy} aria-busy={payAction === 'portal' || undefined} onClick={() => void manage(confirmIdentity, true)}>{payBusy ? ACCOUNT_COPY.openingTwitch : ACCOUNT_COPY.continueWithTwitch}</SupporterActionButton>
    links = [<SupporterActionButton key="back" className={link} type="button" disabled={payBusy} onClick={() => setConfirmIdentity(null)}>{t('Not now')}</SupporterActionButton>]
  }
  // Withdraw is for people who paid; never for a new visitor. The EU
  // withdrawal button's own words.
  const paid = status !== null && status !== 'none' || periods > 0
  if (paid) links.push(<a key="withdraw" className={`${link} pulse-supporter-withdrawal-link`} href={POLICY_LINKS.withdrawal} target="_blank" rel="noopener noreferrer">Withdraw from contract here</a>)

  // Only a known account state names an account or says there is none: before
  // the worker answers, or when it cannot, the card and the Account row stay neutral.
  const identity: CardIdentity = linked ? identityPending ? { kind: 'unknown', reason: 'checking' }
    : profile ? { kind: 'twitch', displayName: profile.displayName, ...(profile.picture ? { picture: profile.picture } : {}) }
    : signedInWithTwitch ? { kind: 'twitch' } : { kind: 'pulse', reference: accountReference(linked.accountId), ...(accountKind === 'installation' ? { connection: 'installation' as const } : {}) }
    : renewalWaiting ? { kind: 'pulse' }
    : !account ? { kind: 'unknown', reason: 'checking' }
    : account.state === 'error' || accountDown ? { kind: 'unknown', reason: 'unavailable' }
    : { kind: 'none' }
  // Likewise the membership: before the server answers, or when it cannot, the
  // card says it is checking or unavailable, never "not a Supporter".
  // The resolved journey already drives the block and its action. Use that
  // same state for the card line, including the gap while membership refreshes.
  const paymentUnresolved = ['stripe-open', 'payment-pending', 'still-confirming', 'previous-payment-unresolved'].includes(state)
  const cardStatus: CardStatus = paymentUnresolved ? 'pending' : state === 'review' ? 'review' : state === 'membership-loading' ? 'checking' : status ?? (identity.kind === 'none' ? 'none' : entitlement?.state === 'error' || entitlement?.state === 'unavailable' ? 'unknown' : 'checking')
  // The card is display: through a failed refresh it keeps the last confirmed
  // look, as the footer says. Only paid controls pause (see onEntitlement).
  const perks = supporterPerksAllowed(entitlement)
  const equipped = perks && entitlement?.state === 'ready' && entitlement.cosmetics?.enabled ? entitlement.cosmetics.finish : null
  const cardLook: CardLook = { finish: look ? look.finish : equipped, paint: look?.paint ?? DEFAULT_SUPPORTER_PAINT, perks }
  const connected = linked !== null || renewalWaiting
  // The card already states an absent connection, so the Account row does not repeat it.
  const accountRow: [string, string] | null = identity.kind === 'unknown' ? [identity.reason === 'checking' ? 'Checking the connection…' : 'Connection status unavailable', 'Your free tools still work.']
    : signedInWithTwitch ? [profile ? `${ACCOUNT_COPY.signedInWithTwitch} as ${profile.displayName}` : ACCOUNT_COPY.signedInWithTwitch, 'Signing in stores a device credential in this extension. Sign out ends this device’s access and removes its signed-in watched history and notes.']
    : connected ? [linked ? `Connected to this extension · ${accountReference(linked.accountId)}` : 'Connected to this extension', accountKind === 'installation' ? 'Connection saved in this browser. My Moments stays here when you sign out.' : 'An invited tester’s StreamPulse account. Sign out ends this device’s access and removes its signed-in watched history and notes.']
    : null
  // Signed out with Twitch sign-in in the build: the sign-in lives here, unless
  // the card's offer already leads with it.
  const signInRow = twitchOn && unlinked && !(offerState === 'on-sale-signed-out' && twitchWindow)
  const signInHint = signingIn === 'interactive'
    ? 'Check the Twitch window to finish signing in. After three minutes, close that window and try again.'
    : signingIn === 'silent' ? 'Checking for an earlier Twitch sign-in…'
    : twitchWindow ? ACCOUNT_COPY.signInHint : 'This browser cannot open the Twitch sign-in window.'
  const signInPrompt = signInRow ? <div data-row="sign-in">
    <dt className="pulse-visually-hidden">StreamPulse</dt>
    <dd>
      <strong>Not signed in</strong>
      <small role="status">{signInHint}{twitchStage === 'tester' ? ` ${ACCOUNT_COPY.testersOnly}` : ''}</small>
    </dd>
    <dd className="pulse-account-link-actions">{twitchWindow ? continueWithTwitch('signin', 'account') : null}</dd>
  </div> : null
  const signOut = <SupporterActionButton ref={signOutButton} type="button" disabled={accountBusy || payBusy || signingIn !== null} onClick={disconnect}>{ACCOUNT_COPY.signOut}</SupporterActionButton>
  // Signed in with Twitch: who, and Sign out, in the place the sign-in was (27 Dec).
  // The frame over Twitch can't sign out, so there it opens the page.
  const signedInRow = !signInPrompt && signedInWithTwitch && accountRow ? <div data-row="signed-in">
    <dt className="pulse-visually-hidden">StreamPulse</dt>
    <dd>
      <strong>{profile ? profile.displayName : accountRow[0]}</strong>
      {profile ? <small>{ACCOUNT_COPY.signedInWithTwitch}.</small> : null}
    </dd>
    <dd className="pulse-account-link-actions">{framed ? <SupporterActionButton type="button" onClick={framed.openPage}>{ACCOUNT_COPY.signOut}<ButtonIcon to="away" /></SupporterActionButton> : signOut}</dd>
  </div> : null
  const topNotice = notice.text && notice.at === 'top'
  const atTop = Boolean(signInPrompt || signedInRow || topNotice)
  const signOutConfirm = confirmDisconnect ? <div className="pulse-journey-confirm" role="group" aria-label="Confirm sign out">
    <p tabIndex={-1} ref={signOutAsk}>Sign out of this extension? {accountKind === 'installation' ? 'Your bookmarks, notes and watched history stay in this browser.' : 'This removes the watched history and notes saved here while signed in. Saves made without an account stay.'} It does not cancel your subscription or stop a payment already in progress. {twitchOn ? 'Continue with Twitch with the same Twitch account to see it here again.' : accountKind === 'installation' ? 'Contact support for help.' : DEVICE_LINK_ENABLED ? 'Connect this extension again to see it here.' : ''}</p>
    <div className="pulse-account-link-actions pulse-journey-actions"><SupporterActionButton aria-busy={accountBusy || payBusy || undefined} type="button" disabled={accountBusy || payBusy} onClick={() => void confirmDisconnection()}>Confirm sign out</SupporterActionButton><SupporterActionButton type="button" onClick={() => { setConfirmDisconnect(false); setFocusNext('sign-out') }}>Stay signed in</SupporterActionButton></div>
  </div> : null
  const accountNotice = <div role="status" aria-live="polite" className="pulse-supporter-account-status" data-account-notice>
    {notice.text && notice.at === 'account' ? <p className="pulse-journey-notice">{notice.text}</p> : null}
  </div>
  const seenInChatLink: SeenInChatLink = { open: null, checkAgain }
  const devicesOffered = linked !== null && entitlement?.state === 'ready' && entitlement.accountKind === 'installation' && entitlement.installationAccountsEnabled === true
  // The Account box shows only with something in it: a sign-in, a connection,
  // what follows the account, or an account action and its outcome. Every
  // account notice comes from an action in the box, and a notice keeps the box,
  // so the box's own status region (there while the box is) announces it. Until
  // then (no Twitch sign-in in this build, nothing connected) one line under the
  // card and the look says who handles payments and links the policies.
  const accountBox = signInRow || accountRow !== null || Boolean(momentsAccount && moments) || everywhereOffered || confirmDisconnect || devicesOffered || Boolean(notice.text && notice.at === 'account')

  // The card's foot is this journey. Your look draws the card with its own banner;
  // on its own the card keeps the real Supporter header.
  const cardMessage = notice.text && notice.at === 'card' ? <p className="pulse-journey-notice" tabIndex={-1} ref={cardNotice}>{notice.text}</p> : null
  const foot = (
    <div className="pulse-journey" data-journey-state={state} data-offer-state={offerState} data-twitch-stage={twitchStage} data-tone={status === 'grace' && state === 'grace' ? 'warn' : undefined}>
      <div role="status" aria-live="polite" className="pulse-journey-status">
        {payAction === 'checkout' ? <span className="pulse-visually-hidden">Preparing checkout…</span> : null}
        {title ? <p className="pulse-journey-title"><strong>{title}</strong></p> : null}
        {body}
        {stale ? <p className="pulse-supporter-detail" data-journey-stale="true">Could not refresh just now; showing the last confirmed status.</p> : null}
        {cardMessage}
      </div>
      {rows}
      {price ? <p className="pulse-supporter-price" data-offer-price><b>{PRICE}</b> <span>{PRICE_PERIOD}</span></p> : null}
      {primary ? <div className="pulse-account-link-actions pulse-journey-actions">{primary}</div> : null}
      {fine ? <p className="pulse-supporter-fine" data-offer-terms>{fine}</p> : null}
      {links.length ? <p className="pulse-journey-links">{links}</p> : null}
    </div>
  )
  // With nothing on sale the journey has nothing to say. The offer then says it
  // once, in its own paragraph (27 Dec). On its own, the card isn't drawn (B, 30 Nov). It stays to say something else: why
  // this browser was signed out, a notice, the withdraw link. The empty journey
  // stays in the page, hidden, so its state is still there to read.
  const noCard = offerState === 'not-on-sale' && !body && !rows && !primary && !links.length && !stale && !(notice.text && notice.at === 'card') && payAction !== 'checkout'
  // A linked Twitch account can still use the free looks when billing
  // isn't deployed. Keep the retry UI for transient failures and stale reads.
  // Billing recovery states take priority, including an unresolved earlier payment.
  const localTrialOnly = state === 'membership-unknown' && signedInWithTwitch && !stale && entitlement?.state === 'unavailable'
    && entitlement.reason === 'not_deployed'
  const card = (stage?: CardStage) => noCard && !stage ? <div hidden data-supporter-card="none">{foot}</div> : <SupporterCard
    identity={identity}
    membership={{ status: cardStatus, months: periods, tenure: supporterTenureForMonths(periods) }}
    look={cardLook}
    title={banner.value.title || 'StreamPulse'}
    stage={stage}
    note={noCard || (localTrialOnly && stage?.trial)
      ? <span className="pulse-supporter-stage-status" data-offer-state="not-on-sale" data-early-access={stage?.early ? '' : undefined}>{t(stage?.early ? EARLY_ACCESS_LINE : NOT_ON_SALE_LINE)}</span>
      : undefined}
  >{localTrialOnly && stage?.trial
    ? <div data-journey-state={state} data-twitch-stage={twitchStage}><div role="status" aria-live="polite">{cardMessage}</div></div>
    : noCard ? <div hidden>{foot}</div> : foot}</SupporterCard>

  return (
    <>
      {/* First in the section: the one-time ask after a Twitch sign-in. Its
          outcome is told in the card's status below, where the ask was. */}
      {moveAsk && snapshot && moveSaves > 0 ? <div data-first-sign-in-move>
        <FirstSignInMove
          scope={snapshot.scope}
          deviceSaves={moveSaves}
          deviceHistory={followsHistory === 'unavailable' ? 0 : snapshot.deviceHistory ?? 0}
          accountName={profile?.displayName ?? null}
          otherAccountSeen={moveAsk.otherAccountSeen}
          onDone={text => { setMoveAsk(null); setNotice(text); setFocusNext('card-notice'); void readMoments() }}
        />
      </div> : null}
      <div className="pulse-supporter-column">
        {atTop ? <div className="pulse-supporter-account-rows">
          {signInPrompt || signedInRow ? <dl className="pulse-supporter-rows">{signInPrompt ?? signedInRow}</dl> : null}
          {signOutConfirm}
          <div role="status" aria-live="polite" className="pulse-supporter-account-status" data-account-notice={signInPrompt ? '' : undefined} data-sign-out-notice="">
            {topNotice || (signInPrompt && notice.text && notice.at === 'account') ? <p className="pulse-journey-notice">{notice.text}</p> : null}
          </div>
        </div> : null}
        {typeof children === 'function' ? children(card, noCard || localTrialOnly) : <>{card()}{children}</>}
      </div>
      {publicCard?.(seenInChatLink)}

      {framed ? null : accountBox ? <PulseSectionCard title="Account" headingLevel={3}>
        <div className="pulse-supporter-account-rows">
          <dl className="pulse-supporter-rows">
            {accountRow ? <div data-row="account">
              <dt>StreamPulse</dt>
              <dd>
                {accountRow[0]}
                <small>{accountRow[1]}</small>
              </dd>
              <dd className="pulse-account-link-actions">{connected ? <>
                {signedInRow ? null : signOut}
                {twitchOn && signedInWithTwitch && twitchWindow ? <SupporterActionButton ref={notYouButton} type="button" className="pulse-account-quiet-button" disabled={accountBusy || payBusy || signingIn !== null} aria-expanded={notYou} onClick={openNotYou}>{profile ? ACCOUNT_COPY.notYou : ACCOUNT_COPY.differentAccount}</SupporterActionButton> : null}
              </> : null}</dd>
            </div> : null}
            {/* What follows the Twitch account to every browser it signs in on, and what stays here. */}
            {momentsAccount && moments ? <AccountFollows
              saves={snapshot?.bookmarksAvailable ? snapshot.moments.filter(moment => moment.savedAt !== undefined).length : null}
              historySync={followsHistory}
              supporter={isSupporter && !stale ? { line: status === 'grace' ? ACCOUNT_FOLLOWS_COPY.supporterGrace : ACCOUNT_FOLLOWS_COPY.supporterActive(renewal?.text ?? null) } : null}
            /> : null}
            {/* Its own row: the account row already holds Sign out and the account switch. */}
            {everywhereOffered ? <div data-row="sign-out-everywhere">
              <dt>All devices</dt>
              <dd>Every browser and extension<small>Sign out everywhere ends every website session and extension signed in to this account. Nothing is deleted from your account.</small></dd>
              <dd className="pulse-account-link-actions"><SupporterActionButton type="button" disabled={accountBusy || payBusy || signingIn !== null} onClick={() => { setConfirmDisconnect(false); setNotYou(false); setDataPanel(null); setNotice('', 'account'); setEverywhere('ask') }}>{ACCOUNT_COPY.signOutEverywhere}</SupporterActionButton></dd>
            </div> : null}
            {/* Download and delete here: a Twitch check, and for delete a typed
                confirmation. Otherwise they live on the website's Account page,
                behind its own sign-in, a recent-sign-in check and a typed confirmation. */}
            {dataOffered ? <div data-row="your-data">
              <dt>Your data</dt>
              <dd>{ACCOUNT_COPY.yourDataRow}<small>{ACCOUNT_COPY.yourDataTwitchHint}</small></dd>
              <dd className="pulse-account-link-actions">
                <SupporterActionButton type="button" disabled={accountBusy || payBusy || signingIn !== null} aria-busy={(dataBusy === 'export' && dataPanel !== 'export_confirm') || undefined} onClick={() => { setDataPanel(null); void downloadData() }}>{dataBusy === 'export' && dataPanel !== 'export_confirm' ? ACCOUNT_COPY.downloading : ACCOUNT_COPY.download}</SupporterActionButton>
                <SupporterActionButton ref={deleteOpenButton} type="button" disabled={accountBusy || payBusy || signingIn !== null} aria-expanded={dataPanel === 'delete'} onClick={openDelete}>{ACCOUNT_COPY.deleteOpen}</SupporterActionButton>
              </dd>
            </div> : twitchOn && signedInWithTwitch ? <div data-row="your-data">
              <dt>Your data</dt>
              <dd>Download or delete your account<small>{ACCOUNT_COPY.yourDataHint}</small></dd>
              <dd className="pulse-account-link-actions"><a href={productLink('account', portalOrigin)} target="_blank" rel="noopener noreferrer">{ACCOUNT_COPY.openAccountPage} <span className="pulse-supporter-ext" aria-hidden="true">↗</span></a></dd>
            </div> : null}
          </dl>
          {momentsAccount && moments ? <p className="pulse-supporter-detail">{ACCOUNT_COPY.followsHint}</p> : null}
          {/* Static explanations stay out of the live account and billing actions. */}
          <details className="pulse-supporter-help">
            <summary>Account help</summary>
            <dl className="pulse-supporter-rows">
            {twitchOn ? <div data-row="new-browser">
              <dt>New browser</dt>
              <dd>Continue with Twitch with the same Twitch account.<small>Your Supporter status comes back after a reinstall or on another browser. No code to copy, no email to confirm.</small></dd>
              <dd />
            </div> : null}
            <div data-row="payments">
              <dt>Payments</dt>
              <dd>Handled by Stripe.<small>Stripe asks for a billing email. {twitchOn ? 'It can differ from your Twitch email. ' : ''}Your card details go to Stripe, not StreamPulse.</small></dd>
              <dd />
            </div>
            {twitchOn ? <div data-row="lost-twitch">
              <dt>Lost Twitch access</dt>
              <dd>You can still manage billing in Stripe with the email you paid with.<small>Billing changes don't move Supporter to another Twitch account. Contact support and we'll help.</small></dd>
              <dd />
            </div> : null}
            </dl>
            <p className="pulse-supporter-detail">Core Pulse tools, your existing accent themes, moment bookmarks, and links to Twitch clips and VODs remain free.</p>
            <p className="pulse-supporter-detail pulse-supporter-policies">
              <a href={POLICY_LINKS.supporterTerms} target="_blank" rel="noopener noreferrer">Supporter terms</a>
              <a href={POLICY_LINKS.refunds} target="_blank" rel="noopener noreferrer">Cancellation &amp; refunds</a>
              <a href={POLICY_LINKS.privacy} target="_blank" rel="noopener noreferrer">Privacy</a>
            </p>
          </details>
          {/* Sign out, Manage subscription and revoke report here, beside their
              rows, not in the card footer a screen above. Always present, so
              the outcome is announced when it arrives. */}
          {signInPrompt ? null : accountNotice}
        </div>
        {notYou && everywhereOffered ? <div className="pulse-journey-confirm" role="group" aria-label={ACCOUNT_COPY.notYouHeading(notYouName)} data-not-you-confirm>
          <p tabIndex={-1} ref={notYouHeading}><strong>{ACCOUNT_COPY.notYouHeading(notYouName)}</strong></p>
          <p>{ACCOUNT_COPY.notYouSentFirst}</p>
          <p>{ACCOUNT_COPY.notYouForget(notYouName, followsHistory === 'on')}</p>
          <div className="pulse-account-link-actions pulse-journey-actions">
            <SupporterActionButton aria-busy={accountBusy || payBusy || signingIn !== null || undefined} type="button" disabled={accountBusy || payBusy || signingIn !== null} onClick={() => { setNotYou(false); void signIn('interactive', true) }}>{ACCOUNT_COPY.notYouSwitch}</SupporterActionButton>
            <SupporterActionButton type="button" onClick={() => { setNotYou(false); setFocusNext('not-you') }}>{ACCOUNT_COPY.notYouKeep(notYouName)}</SupporterActionButton>
          </div>
        </div> : null}
        {everywhereOffered && everywhere === 'ask' ? <div className="pulse-journey-confirm" role="group" aria-label="Confirm sign out everywhere" data-sign-out-everywhere="ask"><p>Sign out everywhere? This ends every StreamPulse website session and signs out every extension connected to this account, including this one. Nothing is deleted from your account, and it does not cancel your subscription. This extension removes its signed-in watched history and notes. Other browsers keep theirs hidden until this account signs in there again. Continue with Twitch with the same Twitch account to sign in again.</p><div className="pulse-account-link-actions pulse-journey-actions"><SupporterActionButton type="button" disabled={everywhereBusy || accountBusy || payBusy} aria-busy={everywhereBusy || undefined} onClick={() => void signOutEverywhere()}>{everywhereBusy ? 'Signing out everywhere…' : 'Confirm sign out everywhere'}</SupporterActionButton><SupporterActionButton type="button" disabled={everywhereBusy} onClick={() => setEverywhere(null)}>Stay signed in</SupporterActionButton></div></div> : null}
        {everywhereOffered && everywhere === 'confirm_identity' ? <div className="pulse-journey-confirm" role="group" aria-label={ACCOUNT_COPY.confirmHeading} data-sign-out-everywhere="confirm-identity"><p><strong>{ACCOUNT_COPY.confirmHeading}</strong></p><p>{ACCOUNT_COPY.confirmEverywhereBody}</p><div className="pulse-account-link-actions pulse-journey-actions"><SupporterActionButton className="pulse-twitch-signin" type="button" disabled={everywhereBusy} aria-busy={everywhereBusy || undefined} onClick={() => void signOutEverywhere(true)}><TwitchGlitch />{everywhereBusy ? ACCOUNT_COPY.openingTwitch : ACCOUNT_COPY.continueWithTwitch}</SupporterActionButton><SupporterActionButton type="button" disabled={everywhereBusy} onClick={() => setEverywhere(null)}>{t('Not now')}</SupporterActionButton></div></div> : null}
        {dataOffered && dataPanel === 'export_confirm' ? <div className="pulse-journey-confirm" role="group" aria-label={ACCOUNT_COPY.confirmHeading} data-your-data="confirm-identity"><p><strong>{ACCOUNT_COPY.confirmHeading}</strong></p><p>{ACCOUNT_COPY.confirmDownloadBody}</p><div className="pulse-account-link-actions pulse-journey-actions"><SupporterActionButton className="pulse-twitch-signin" type="button" disabled={dataBusy !== null} aria-busy={dataBusy === 'export' || undefined} onClick={() => void downloadData(true)}><TwitchGlitch />{dataBusy === 'export' ? ACCOUNT_COPY.openingTwitch : ACCOUNT_COPY.continueWithTwitch}</SupporterActionButton><SupporterActionButton type="button" disabled={dataBusy !== null} onClick={() => setDataPanel(null)}>{t('Not now')}</SupporterActionButton></div></div> : null}
        {dataOffered && dataPanel === 'delete' ? <div className="pulse-journey-confirm" role="group" aria-label={ACCOUNT_COPY.deleteHeading} data-your-data="delete">
          <p><strong>{ACCOUNT_COPY.deleteHeading}</strong></p>
          <p>{ACCOUNT_COPY.deleteBody}</p>
          <p>{ACCOUNT_COPY.deleteStays} {ACCOUNT_COPY.deleteTwitch}</p>
          <label className="pulse-settings-field pulse-account-delete-phrase">
            <span>Type <strong>{ACCOUNT_DELETE_PHRASE}</strong> to confirm</span>
            <input ref={deletePhraseInput} className="pulse-settings-input" type="text" value={deletePhrase} readOnly={dataBusy !== null} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={event => setDeletePhrase(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && deleteReady) void deleteData() }} />
          </label>
          <div className="pulse-account-link-actions pulse-journey-actions">
            <SupporterActionButton className="pulse-account-danger" type="button" disabled={!deleteReady || dataBusy !== null || accountBusy || payBusy} aria-busy={dataBusy === 'delete' || undefined} onClick={() => void deleteData()}>{dataBusy === 'delete' ? ACCOUNT_COPY.deleting : ACCOUNT_COPY.deleteConfirm}</SupporterActionButton>
            <SupporterActionButton type="button" disabled={dataBusy !== null} onClick={() => { setDataPanel(null); setDeletePhrase(''); setFocusNext('delete-open') }}>{ACCOUNT_COPY.deleteKeep}</SupporterActionButton>
          </div>
        </div> : null}
        {dataOffered && dataPanel === 'delete_unknown' ? <div className="pulse-account-link-actions pulse-journey-actions" data-your-data="unknown"><SupporterActionButton type="button" disabled={dataBusy !== null || accountBusy || payBusy} aria-busy={dataBusy === 'check' || undefined} onClick={() => void deleteData(true)}>{dataBusy === 'check' ? ACCOUNT_COPY.checking : ACCOUNT_COPY.checkAgain}</SupporterActionButton></div> : null}
        {atTop ? null : signOutConfirm}
        {devicesOffered ? <details className="pulse-journey-devices" onToggle={event => { if (event.currentTarget.open && devices === null) void listDevices() }}>
          <summary>Connected extensions</summary>
          <p className="pulse-supporter-detail">Revoke an extension you no longer recognize. Use Sign out above to leave this browser.</p>
          {devices?.state === 'ready' ? <ul>{devices.devices.map(device => <li key={device.id}>
            <span>{device.label} {accountReference(device.id)}{device.id === devices.currentDeviceId ? ' · This extension' : ''}{device.revokedAt ? ' · Revoked' : ''}</span><span className="pulse-supporter-detail">{t('Connected')} {shortDate(device.createdAt)}</span>
            {!device.revokedAt && device.id !== devices.currentDeviceId ? <div className="pulse-account-link-actions pulse-journey-actions">{revokeDevice === device.id ? <><span>Revoke this extension’s access?</span><SupporterActionButton aria-busy={devicesBusy || undefined} type="button" disabled={devicesBusy} onClick={() => void confirmRevokeDevice(device.id)}>Confirm revoke</SupporterActionButton><SupporterActionButton type="button" disabled={devicesBusy} onClick={() => setRevokeDevice(null)}>Keep connection</SupporterActionButton></> : <SupporterActionButton type="button" disabled={devicesBusy} onClick={() => setRevokeDevice(device.id)}>Revoke connection</SupporterActionButton>}</div> : null}
          </li>)}</ul> : <p role="status">{devicesBusy ? 'Loading connections…' : devices === null ? 'Refresh to see current connections.' : 'Connections could not be loaded.'}</p>}
          <div className="pulse-account-link-actions pulse-journey-actions"><SupporterActionButton aria-busy={devicesBusy || undefined} type="button" disabled={devicesBusy} onClick={() => void listDevices()}>Refresh connections</SupporterActionButton>{devices?.state === 'ready' && devices.nextCursor ? <SupporterActionButton aria-busy={devicesBusy || undefined} type="button" disabled={devicesBusy} onClick={() => void listDevices(devices.nextCursor)}>Next connections</SupporterActionButton> : null}</div>
        </details> : null}
      </PulseSectionCard> : <p className="pulse-supporter-detail pulse-supporter-policies" data-supporter-footline>
        <a href={POLICY_LINKS.privacy} target="_blank" rel="noopener noreferrer">Privacy</a>
      </p>}
    </>
  )
}
