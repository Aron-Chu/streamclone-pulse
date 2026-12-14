import { t, uiLanguage } from '../uiText.ts'
import { computeTrend, trendArrowGlyph } from '@streampulse/pulse-core'
import * as react from 'react'
import { useEffect, useState } from 'react'
import * as jsx from 'react/jsx-runtime'
import { sendBackgroundMessage } from '../../content/bridge.ts'
import { subscribeChatSeconds } from '../../content/chatSpeed.ts'
import { getPrimaryVideo } from '../../content/twitch.ts'
import { extensionEmoteImageUrls } from '../../shared/emoteUrl.ts'
import type { TopSlotProps, TopSlotView } from '../../shared/topSlotContract.ts'
import { resolveGameArtCandidates } from '../gameArt.ts'
import { hostedChunkLoader } from '../hostedChunk.ts'
import { LiveMetricIcon } from '../liveMetricIcons.tsx'
import { BookmarkGlyph, useMomentBookmarks } from '../momentBookmarks.tsx'
import { useReducedMotion } from '../motion/useReducedMotion.ts'
import { spikeLead } from '../useChatSpeed.ts'

// Checked by shape (F6): a page element named __pulseTopSlot can show through window's named access.
const registeredTopSlot = (): TopSlotView | undefined => typeof globalThis.__pulseTopSlot === 'function' ? globalThis.__pulseTopSlot : undefined

/** The top of the panel, from content/top-slot.js (src/shared/topSlotContract.ts). */
export const loadTopSlot = hostedChunkLoader(
  'TOP_SLOT_SCRIPT',
  registeredTopSlot,
  () => { globalThis.__pulseTopSlotHost ??= {
    t, uiLanguage, computeTrend, trendArrowGlyph, react, jsx, seconds: subscribeChatSeconds, getPrimaryVideo, emoteUrls: extensionEmoteImageUrls, gameArt: resolveGameArtCandidates,
    LiveMetricIcon, useReducedMotion, BookmarkGlyph, useMomentBookmarks, spikeLead, send: sendBackgroundMessage, chunk: hostedChunkLoader,
  } },
)

/**
 * The part that ships in content/twitch.js: the header's last row, held at the
 * tube's height so nothing moves when the script arrives and draws in it.
 */
export function TopSlotHost(props: TopSlotProps) {
  const [View, setView] = useState<TopSlotView | undefined>(registeredTopSlot)
  useEffect(() => {
    if (!View) void loadTopSlot().then(view => view && setView(() => view))
  }, [View])
  return <div className="pulse-top-slot">{View ? <View {...props} /> : null}</div>
}
