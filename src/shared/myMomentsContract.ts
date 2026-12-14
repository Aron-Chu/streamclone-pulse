/**
 * Contract between the Twitch content script and `content/my-moments.js`, the
 * lazily injected script that carries My Moments inside the panel
 * (src/ui/MyMomentsPanel.tsx): this channel's saves, behind the bar's bookmark.
 * It never counts against the content script's size budget.
 *
 * Like the Settings window, the view renders inside the overlay's own React tree, so
 * it takes React and the bridge from the content script in one object, handed
 * over before the content script asks the worker for the script
 * (src/ui/myMomentsLoader.ts). vite.myMoments.config.ts turns the script's
 * imports of them into reads of that object, so the build fails if the view
 * imports anything else from them.
 */

import type { MyMomentsPanel } from '../ui/MyMomentsPanel.tsx'

/** Packages the script takes whole from the host: package → host key. */
export const MY_MOMENTS_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
} as const

/** Modules the script takes from the host, by repo-relative path: each export it may import → the host key that carries it. */
export const MY_MOMENTS_SHARED_MODULES = {
  'src/content/bridge.ts': { sendBackgroundMessage: 'send' },
  'src/ui/FeedbackButton.tsx': { FeedbackButton: 'feedback' },
} as const

export interface MyMomentsHost {
  react: typeof import('react')
  jsx: typeof import('react/jsx-runtime')
  send: typeof import('../content/bridge.ts').sendBackgroundMessage
  feedback: typeof import('../ui/FeedbackButton.tsx').FeedbackButton
}

export type MyMomentsPanelView = typeof MyMomentsPanel

declare global {
  /** Set by the content script before it asks for the script; read once when the script runs. */
  var __pulseMyMomentsHost: MyMomentsHost | undefined
  /** Registered by content/my-moments.js in the extension's isolated world. */
  var __pulseMyMoments: MyMomentsPanelView | undefined
}
