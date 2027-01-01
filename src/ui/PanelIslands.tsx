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

/** content/islands.js, asked for once an extra island is on the panel or the Add sheet opens (src/shared/islandsContract.ts). */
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

export const FOLLOWS_ISLAND = ['follows'] as const

/**
 * Following, or the Add sheet's extras (★I2-I6), on the live panel. Nothing loads or draws until
 * one is on, or the Add sheet wants its tiles. Following sits above the chart, so its place is held while the script loads.
 */
export function PanelIslands(props: IslandsProps) {
  const [View, setView] = useState<IslandsView | null>()
  const wanted = props.shown.length > 0 || !!props.tiles
  useEffect(() => {
    if (!wanted || View) return
    let current = true
    void loadIslands().then(view => { if (current) setView(() => view ?? null) })
    return () => { current = false }
  }, [wanted, View])
  if (View === undefined && props.onHide) return <div className="pulse-section-card pulse-follows-island" />
  return wanted && View ? <View {...props} /> : null
}
