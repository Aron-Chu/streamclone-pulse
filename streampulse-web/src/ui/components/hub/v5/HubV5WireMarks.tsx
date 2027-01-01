/**
 * What the live wire draws on the activity chart (VITE_PUBLIC_HUB_WIRE): the hovered row's bar, outlined with a
 * ring over it, and the newest arrival's emote (or a dot) on the newest bar with one ring opening around it.
 * One stable settle layer (an html layer: hidden while the view moves, placed again at settle) whose content
 * subscribes to a small store, so a hover never re-renders the chart.
 */
import { useState, useSyncExternalStore } from 'react'
import type { SpLayer, SpLayerContext } from '@streampulse/pulse-charts/spchart'
import { emoteDisplaySrc } from '../../../../lib/emoteAssetUrl'

export interface WireMarkEvent {
  /** Changes with each arrival, so its motion plays again. */
  key: number
  img: string | null
  animate: boolean
}

export interface WireMarkState {
  /** The hovered or focused row's time (epoch ms). */
  hover: number | null
  ev: WireMarkEvent | null
  /** The bar under the pointer on the graph, from and to (epoch ms): the wire lights the rows in it, and Picking up on the newest. */
  bar?: { from: number; to: number; newest: boolean } | null
}

export interface WireMarkStore {
  get(): WireMarkState
  set(patch: Partial<WireMarkState>): void
  subscribe(listener: () => void): () => void
}

export function createWireMarkStore(): WireMarkStore {
  let state: WireMarkState = { hover: null, ev: null, bar: null }
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(patch) {
      const next = { ...state, ...patch }
      if (next.hover === state.hover && next.ev === state.ev && next.bar === state.bar) return
      state = next
      for (const listener of [...listeners]) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export interface WireBar {
  /** The bar's centre, plot px. */
  x: number
  /** The bar's top inside the rates panel, px. */
  top: number
  w: number
  h: number
}

type BarCtx = Pick<SpLayerContext, 'data' | 'level' | 'xOfIndex' | 'yRates' | 'box' | 'width'>

/**
 * The settled bar holding `ms`, as the chart draws it: the bar grid is UTC-aligned, a bar's height is the chat
 * average over its measured samples (coverage 2 is not measured). Null when it is out of view or unmeasured.
 */
export function wireBarAt(ctx: BarCtx, ms: number): WireBar | null {
  const { data, level } = ctx
  const n = data.chat.length
  const slot = level.slotMs
  if (!(n > 0) || !(slot > 0) || !(data.stepMs > 0) || !Number.isFinite(ms)) return null
  const t = Math.floor(ms / slot) * slot
  const from = Math.max(0, Math.min(n, Math.ceil((t - data.startMs) / data.stepMs)))
  const to = Math.max(0, Math.min(n, Math.ceil((t + slot - data.startMs) / data.stepMs)))
  if (to <= from) return null
  let sum = 0
  let count = 0
  for (let i = from; i < to; i += 1) {
    if (data.coverage[i] === 2) continue
    const v = data.chat[i]!
    if (Number.isFinite(v)) {
      sum += v
      count += 1
    }
  }
  if (!count) return null
  const x = ctx.xOfIndex((from + to) / 2)
  if (!(x >= 0 && x <= ctx.width)) return null
  const pitch = Math.abs(ctx.xOfIndex(from + Math.max(1, level.step)) - ctx.xOfIndex(from))
  const top = ctx.yRates(sum / count) - ctx.box.y
  return { x, top, w: Math.max(4, Math.min(48, pitch * 0.72)), h: Math.max(0, ctx.box.height - top) }
}

/** The newest measured bar in view: the last one, or up to two before it while the last is still unmeasured. */
export function wireNewestBar(ctx: BarCtx): WireBar | null {
  const { data, level } = ctx
  const n = data.chat.length
  if (!(n > 0)) return null
  const last = data.startMs + (n - 1) * data.stepMs
  for (let k = 0; k < 3; k += 1) {
    const bar = wireBarAt(ctx, last - k * level.slotMs)
    if (bar) return bar
  }
  return null
}

const round = (v: number) => Math.round(v * 10) / 10

function WireMarks({ store, ctx }: { store: WireMarkStore; ctx: BarCtx }) {
  const state = useSyncExternalStore(store.subscribe, store.get, store.get)
  const hover = state.hover != null ? wireBarAt(ctx, state.hover) : null
  const ev = state.ev ? wireNewestBar(ctx) : null
  return (
    <>
      {hover ? (
        <>
          <span className="hw-mark-bar" data-hub-wire-bar="" style={{ left: round(hover.x - hover.w / 2), top: round(hover.top), width: round(hover.w), height: round(hover.h) }} />
          <span className="hw-mark-ring" style={{ left: round(hover.x), top: round(hover.top - 13) }} />
        </>
      ) : null}
      {ev && state.ev ? (
        <span key={state.ev.key} className={`hw-ev${state.ev.animate ? ' hw-go' : ''}`} data-hub-wire-event="" style={{ left: round(ev.x), top: round(ev.top - 13) }}>
          <span className="hw-ev-ring" />
          <EventPic src={state.ev.img} />
        </span>
      ) : null}
    </>
  )
}

function EventPic({ src }: { src: string | null }) {
  const url = src ? emoteDisplaySrc(src, 18) : undefined
  const [failed, setFailed] = useState(false)
  if (!url || failed) return <span className="hw-ev-dot" />
  return <img className="hw-ev-pic" src={url} alt="" width={18} height={18} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}

/** The wire's chart layer; make it once per store (the chart re-renders layers only when the array changes). */
export function hubWireLayer(store: WireMarkStore): SpLayer {
  return {
    id: 'hub-wire',
    panel: 'rates',
    mode: 'settle',
    surface: 'html',
    render(ctx) {
      return <WireMarks store={store} ctx={ctx} />
    },
  }
}

/** The store and its one layer, stable for the page's life. */
export function useHubWireMarks(): { store: WireMarkStore; layers: readonly SpLayer[] } {
  const [marks] = useState(() => {
    const store = createWireMarkStore()
    return { store, layers: [hubWireLayer(store)] as readonly SpLayer[] }
  })
  return marks
}
