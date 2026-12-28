import * as react from 'react'
import { useEffect, useState } from 'react'
import * as jsx from 'react/jsx-runtime'
import type { OneLineView } from '../shared/oneLineContract.ts'
import { CHART_PALETTES } from './chartLook.ts'
import { hostedChunkLoader } from './hostedChunk.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'

/** content/one-line.js, asked for the first time the chart is set to one line. */
export const loadOneLine = hostedChunkLoader(
  'ONE_LINE_SCRIPT',
  () => globalThis.__pulseOneLine,
  () => { globalThis.__pulseOneLineHost ??= { react, jsx, emoteImg: PulseEmoteImg, palettes: CHART_PALETTES } },
)

/** The single graph once its script is in; null before that, and when it can't load, so the three-line chart stays. */
export function useOneLine(on: boolean): OneLineView | null {
  const [View, setView] = useState<OneLineView | null>(() => globalThis.__pulseOneLine ?? null)
  useEffect(() => { if (on) void loadOneLine().then(view => { if (view) setView(() => view) }) }, [on])
  return on ? View : null
}
