import type { BackgroundRequest } from '../shared/messages.ts'
import type { WindowFrameKind } from './pulseBroadcastTargets.ts'
import type { MyMomentsRequest } from '../shared/myMoments.ts'
import { NOTE_LIMIT, type LibraryPreferences } from '../ui/library/model.ts'

const KEEP_DAYS: readonly number[] = [7, 30, 90]

/**
 * What the Settings window's framed My Moments page (src/windowFrame/) may ask
 * of My Moments. It is our own page, but it sits inside a Twitch tab, so it
 * gets only what browsing needs: the list, a note, removing one save or one
 * History entry with Undo, and keeping History longer. Clearing History,
 * keeping it for less time, sync and imports drop or move data, so they stay
 * on the StreamPulse page.
 *
 * `preferences` is what this browser keeps now: the frame may only lengthen it.
 */
export function windowFrameMayRun(message: MyMomentsRequest, preferences: LibraryPreferences): boolean {
  if (message.type !== 'MY_MOMENTS') return false
  if (message.action === 'load' || message.action === 'recent') return true
  if (message.action !== 'mutate') return false
  const command = message.command
  switch (command.kind) {
    case 'unsave':
    case 'remove-visit':
    case 'restore-visit':
      return true
    case 'edit':
      return typeof command.note === 'string' && command.note.length <= NOTE_LIMIT
    // Undo of a Remove only: the save comes back with the time it had.
    case 'save':
      return Number.isSafeInteger(command.savedAt) && command.savedAt! > 0
    // Longer only, and nothing else changed: a shorter keep drops History.
    case 'preferences': {
      const value = command.value as Partial<LibraryPreferences> | null
      return !!value && Object.keys(value).length === 2 && value.captureHistory === preferences.captureHistory
        && KEEP_DAYS.includes(value.retentionDays as number) && value.retentionDays! > preferences.retentionDays
    }
    default:
      return false
  }
}

/**
 * What the Settings window's framed Supporter page (src/windowFrame/
 * SupporterFrame.tsx) may ask, past its message list
 * (WINDOW_FRAME_SUPPORTER_MESSAGES): reading membership and the account,
 * signing in with Twitch (the worker opens Twitch's own window), Stripe's
 * checkout and portal (the worker opens Stripe's page), and the looks.
 * Sign out, sign out everywhere, download and delete, starting or cancelling
 * a website link and changing Seen in chat stay on the StreamPulse page.
 */
export function supporterFrameMayRun(message: BackgroundRequest): boolean {
  switch (message.type) {
    case 'SUPPORTER_ACCOUNT':
      // Cancel ends a website link the page started, and drops a renewal in flight: the page's.
      return message.action === 'status' || message.action === 'poll'
    // Sign in only; switching accounts (forceVerify) is the Account box's, on the page.
    case 'TWITCH_SIGN_IN':
      return message.action === 'status' || (message.action === 'sign_in' && message.forceVerify !== true)
    case 'SUPPORTER_CHAT_BADGE':
      return message.action === 'status'
    case 'SUPPORTER_ENTITLEMENT':
    case 'SUPPORTER_APPEARANCE':
    case 'SUPPORTER_BILLING':
    case 'SUPPORTER_FINISH_INTENT':
    case 'SUPPORTER_COSMETICS':
    case 'OPEN_SETTINGS_HOST':
      return true
    default:
      return false
  }
}

/**
 * What the Settings window's framed In chat page (src/windowFrame/
 * InChatFramePage.tsx, board widgets-clip round 2 ★7A) may ask, past its
 * message list (WINDOW_FRAME_IN_CHAT_MESSAGES): reading membership, and Seen
 * in chat's read, on and off. Turning on still runs the consent step and
 * Twitch's own window, and the page first checks that the browser reports it
 * fully in view and uncovered (visibilityGuard.ts). The wave change and
 * everything else stay with the StreamPulse page and Your look.
 */
export function inChatFrameMayRun(message: BackgroundRequest): boolean {
  switch (message.type) {
    case 'SUPPORTER_CHAT_BADGE':
      return message.action === 'status' || message.action === 'on' || message.action === 'off'
    case 'SUPPORTER_ENTITLEMENT':
    case 'OPEN_SETTINGS_HOST':
      return true
    default:
      return false
  }
}

/**
 * Past the message lists, what the sender may run: the framed Supporter and
 * In chat pages only their actions above; everyone else as the lists say
 * (My Moments' frame is narrowed where its handler reads what this browser keeps).
 */
export function framedPageMayRun(frame: WindowFrameKind | null, message: BackgroundRequest): boolean {
  return frame === 'supporter' ? supporterFrameMayRun(message) : frame === 'in-chat' ? inChatFrameMayRun(message) : true
}

/** The worker's answer when the frame asks for something it may not do; the frame offers the StreamPulse page instead. */
export const WINDOW_FRAME_REFUSED = 'Do that on the StreamPulse page.'
