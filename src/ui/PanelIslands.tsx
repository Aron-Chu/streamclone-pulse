import * as react from 'react'
import { useEffect, useState } from 'react'
import * as jsx from 'react/jsx-runtime'
import { topViewers } from './viewerAvailability.ts'
import { prefersReducedMotion } from './motion/useReducedMotion.ts'
import { formatMomentOffset, deriveLiveStats, toLiveStatsInputFromExtension } from '@streampulse/pulse-core'
import { sendBackgroundMessage } from '../content/bridge.ts'
import type { IslandsProps, IslandsView } from '../shared/islandsContract.ts'
import { buildTwitchVodUrl } from '../shared/pastVods.ts'
import { hostedChunkLoader } from './hostedChunk.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'
import { PulseSectionCard } from './PulseSectionCard.tsx'

/** content/islands.js, asked for once an extra island is on the panel (src/shared/islandsContract.ts). */
const loadIslands = hostedChunkLoader(
  'ISLANDS_SCRIPT',
  // Checked by shape: a page element named __pulseIslands can show through window's named access.
  () => typeof globalThis.__pulseIslands === 'function' ? globalThis.__pulseIslands : undefined,
  () => {
    globalThis.__pulseIslandsHost ??= {
      react, jsx, topViewers, prefersReducedMotion, formatMomentOffset, buildTwitchVodUrl, send: sendBackgroundMessage, PulseSectionCard, PulseEmoteImg, deriveLiveStats, toLiveStatsInput: toLiveStatsInputFromExtension,
    }
  },
)

/** The Add sheet's extras (★I2-I6) on the live panel. Nothing loads or draws until one is on. */
export function PanelIslands(props: IslandsProps) {
  const [View, setView] = useState<IslandsView | null>(null)
  const wanted = props.shown.length > 0
  useEffect(() => {
    if (!wanted || View) return
    let current = true
    void loadIslands().then(view => { if (current && view) setView(() => view) })
    return () => { current = false }
  }, [wanted, View])
  return wanted && View ? <View {...props} /> : null
}
