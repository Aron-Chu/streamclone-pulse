/**
 * Where Twitch's chat lines are, for the two chat decorators (Seen in chat
 * crests and chat effects). Kept apart from chatBadgeDom.ts so the chat
 * effects file doesn't carry the crest artwork.
 *
 * Selector tables are ordered and were checked against captured markup
 * (tests/fixtures/chat-badges/*.html; native captured 2026-10-09 from a public
 * channel's popout chat).
 */

export type ChatStyle = 'native' | '7tv'

/** Message containers, most specific first: 7TV replaces Twitch's list with its own. */
export const CHAT_CONTAINERS: ReadonlyArray<readonly [string, ChatStyle]> = [
  ['.seventv-chat-list', '7tv'],
  ['[data-test-selector="chat-scrollable-area__message-container"]', 'native'],
  ['.chat-scrollable-area__message-container', 'native'],
]

/** One chat line per style. BTTV decorates native lines; FFZ renders its own with the same class. */
export const CHAT_LINE: Record<ChatStyle, string> = {
  native: '.chat-line__message',
  '7tv': '.seventv-message',
}

export function locateChat(root: ParentNode): { container: Element; style: ChatStyle } | null {
  for (const [selector, style] of CHAT_CONTAINERS) {
    const container = root.querySelector(selector)
    if (container) return { container, style }
  }
  return null
}

/** A container's lines, newest (bottom, on screen) first. */
export function newestFirst(container: Element): Element[] {
  return Array.from(container.children).reverse()
}
