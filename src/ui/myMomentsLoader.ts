import { FeedbackButton } from './FeedbackButton.tsx'
import * as react from 'react'
import * as jsx from 'react/jsx-runtime'
import { sendBackgroundMessage } from '../content/bridge.ts'
import type { MyMomentsHost } from '../shared/myMomentsContract.ts'
import { hostedChunkLoader } from './hostedChunk.ts'

/** What content/my-moments.js takes from this content script (src/shared/myMomentsContract.ts). */
export function myMomentsHost(): MyMomentsHost {
  return { react, jsx, feedback: FeedbackButton, send: sendBackgroundMessage }
}

/**
 * My Moments in the panel, from content/my-moments.js: at once when the worker
 * has already injected it, else after one ask. Null when it cannot load; a
 * later call asks again.
 */
export const loadMyMoments = hostedChunkLoader(
  'MY_MOMENTS_SCRIPT',
  // Checked by shape: a page element named __pulseMyMoments can show through window's named access.
  () => typeof globalThis.__pulseMyMoments === 'function' ? globalThis.__pulseMyMoments : undefined,
  () => { globalThis.__pulseMyMomentsHost ??= myMomentsHost() },
)
