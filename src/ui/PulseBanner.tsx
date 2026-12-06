import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import type { AfterglowApi, AfterglowCreate } from '../shared/afterglowContract.ts'
import type { PulsePayload } from '../shared/messages.ts'
import { DEFAULT_PULSE_BANNER, PULSE_BANNER_CHANNELS_KEY, PULSE_BANNER_KEY, PULSE_SPIKE_EMOTES_KEY, getPulseBanner, getPulseBannerChannels, getPulseSpikeEmotes, normalizePulseBanner, normalizePulseBannerChannels, normalizePulseSpikeEmotes, setPulseBanner, setPulseBannerChannel, setPulseSpikeEmote, type PulseBannerChannels, type PulseBannerMode, type PulseBannerPreference, type PulseSpikeEmotes, type SpikeEmotePick } from '../shared/storage.ts'
import { hostedChunkLoader } from './hostedChunk.ts'
import { SaveFailure, SaveStatus, useSaveStatus } from './SaveStatus.tsx'
import { useChatRate, useChatSeen, useChatSpike } from './useChatSpeed.ts'
import { useSampleView } from './sampleView.ts'

// Original StreamPulse marks (the pulse line, a spark and a diamond), drawn in
// the paint's colours. Nothing is fetched, so the backdrop draws even when
// other sites' images are blocked, and CSS alone moves it.
const ART = ['M1 10h4l2-6 3 10 2-6h5', 'M9 2l2 5 5 2-5 2-2 5-2-5-5-2 5-2z', 'M9 4l5 5-5 5-5-5z']

// Emote rain's original Pulse faces: grin, wow, laugh, the pulse as a mouth,
// heart eyes and a heart. The face takes the paint; features stay dark.
const r2 = (n: number) => Math.round(n * 100) / 100
const heart = (x: number, y: number, s: number) => `M${x} ${r2(y + 10 * s)}C${r2(x - 13 * s)} ${r2(y + 2 * s)} ${r2(x - 12 * s)} ${r2(y - 9 * s)} ${r2(x - 5 * s)} ${r2(y - 9 * s)}C${r2(x - 2 * s)} ${r2(y - 9 * s)} ${x} ${r2(y - 6 * s)} ${x} ${r2(y - 4 * s)}C${x} ${r2(y - 6 * s)} ${r2(x + 2 * s)} ${r2(y - 9 * s)} ${r2(x + 5 * s)} ${r2(y - 9 * s)}C${r2(x + 12 * s)} ${r2(y - 9 * s)} ${r2(x + 13 * s)} ${r2(y + 2 * s)} ${x} ${r2(y + 10 * s)}Z`
const eyes = (y: number, rx: number, ry: number, left = 24, right = 40) => <><ellipse className="pulse-face-feature" cx={left} cy={y} rx={rx} ry={ry} /><ellipse className="pulse-face-feature" cx={right} cy={y} rx={rx} ry={ry} /></>
const FACES = [
  <>{eyes(27, 3.2, 4.4)}<path className="pulse-face-feature" d="M19 35H45A13 13 0 0 1 19 35Z" /></>,
  <>{eyes(27, 4.4, 5.2, 23, 41)}<ellipse className="pulse-face-feature" cx={32} cy={43} rx={5} ry={6.4} /><circle className="pulse-face-shine" cx={24.5} cy={25.2} r={1.6} /><circle className="pulse-face-shine" cx={42.5} cy={25.2} r={1.6} /></>,
  <><path className="pulse-face-line" d="M19 30l5-6 5 6M35 30l5-6 5 6" /><path className="pulse-face-feature" d="M18 35H46A14 14 0 0 1 18 35Z" /></>,
  <>{eyes(26, 3.2, 4.2)}<path className="pulse-face-line" d="M15 40h6l3-8 4 15 4-11 3 4h10" /></>,
  <><path className="pulse-face-shine" d={heart(24, 27, 0.55) + heart(40, 27, 0.55)} /><path className="pulse-face-line" d="M40.9 39.5A10 10 0 0 1 23.1 39.5" /></>,
]
function Face({ n }: { n: number }) {
  if (n === 5) return <><path className="pulse-face" d={heart(32, 33, 1.75)} /><ellipse className="pulse-face-glow" cx={23} cy={22} rx={5} ry={3.2} /></>
  return <><circle className="pulse-face" cx={32} cy={32} r={24} /><path className="pulse-face-line pulse-face-chin" d="M52.5 42.4A23 23 0 0 1 11.5 42.4" /><ellipse className="pulse-face-glow" cx={23} cy={19} rx={7} ry={4.5} />{FACES[n]}</>
}

/** Afterglow's rate and spikes, from the panel's own live numbers: chat in the latest finished minute, and the newest peak while it is still fresh. */
export function afterglowSignal(payload: Pick<PulsePayload, 'isLive' | 'currentOffsetSeconds' | 'rollups' | 'peaks'> | null | undefined): { perMinute: number; spikeAt?: number } {
  if (!payload) return { perMinute: 0 }
  const minute = [...payload.rollups].reverse().find(rollup => rollup.finalized !== false && !rollup.missing)
  const peak = payload.peaks?.reduce<number | undefined>((latest, item) => latest === undefined || item.offsetSeconds > latest ? item.offsetSeconds : latest, undefined)
  const fresh = payload.isLive && peak !== undefined && payload.currentOffsetSeconds - peak <= 150
  return { perMinute: minute?.chatCount ?? 0, ...(fresh ? { spikeAt: peak } : {}) }
}

/** The style to draw on this channel: a member's channel-only style wins over the one kept for every channel. */
export function channelBanner(value: PulseBannerPreference, channels: PulseBannerChannels, login?: string): PulseBannerPreference {
  const mode = login ? channels[login] : undefined
  return mode ? { ...value, mode } : value
}

/**
 * The Afterglow renderer: extension pages register it at load; a Twitch tab asks the worker for content/afterglow.js once.
 * A bridge that fails ends in a plain line, not a thrown effect.
 */
// Checked by shape: a page element named __pulseAfterglow can show through window's named access.
const afterglowFn = (): AfterglowCreate | undefined => typeof globalThis.__pulseAfterglow === 'function' ? globalThis.__pulseAfterglow : undefined
export const loadAfterglow = hostedChunkLoader<AfterglowCreate>('AFTERGLOW_SCRIPT', afterglowFn)

/** The paint's colour and its bright core, or the accent for the default paint. */
function afterglowColors(canvas: HTMLCanvasElement): [string, string] {
  const style = getComputedStyle(canvas)
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return canvas.parentElement?.dataset.finish
    ? [read('--pulse-paint-base', '#78dce8'), read('--pulse-paint-core', '#e3f8fb')]
    : [read('--pulse-accent-soft', '#c4b5fd'), read('--pulse-accent-ink', '#ddd6fe')]
}
// The backdrop setting (10 to 70, 35 by default) as the line's brightness.
const afterglowStrength = (intensity: number) => 0.55 + intensity / 70 * 0.9

/**
 * Afterglow's canvas. It draws only light: the rate and spikes it is given
 * come from numbers the panel already shows, and it changes none of them.
 * `replay` plays one spike each time it changes (the try-on's Replay a spike);
 * `paused` keeps the resting line still, so only that spike moves.
 * Without WebGL2 it keeps a plain line.
 */
/** The newest peak Afterglow played on this page, so a header drawn again (after Quick settings) does not play it twice. */
let playedSpikeAt: number | undefined

function AfterglowLine({ finish, intensity, perMinute: minute = 0, spikeAt, replay = 0, still, chat }: { finish?: string | null; intensity: number; perMinute?: number; spikeAt?: number; replay?: number; still?: boolean; chat?: string }) {
  // Live chat, read on this computer, moves the line within seconds; the panel's finished minute is the fallback.
  const perMinute = useChatRate(chat) ?? minute
  const ref = useRef<HTMLCanvasElement>(null)
  const api = useRef<AfterglowApi | null>(null)
  const pending = useRef(false)
  const latest = useRef({ intensity, perMinute })
  latest.current = { intensity, perMinute }
  const [plain, setPlain] = useState(false)
  // A sample panel uses the renderer only if this page already has it; it never asks the worker.
  const sample = useSampleView()
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let live = true
    void (sample ? Promise.resolve(afterglowFn() ?? null) : loadAfterglow()).then(create => {
      if (!live) return
      const [color, hot] = afterglowColors(canvas)
      const title = canvas.closest('header, .pulse-supporter-card-banner')?.querySelector<HTMLElement>('h2, strong') ?? null
      const onUnavailable = () => { if (live) setPlain(true) }
      api.current = create?.(canvas, { color, hot, intensity: afterglowStrength(latest.current.intensity), title, still, onUnavailable }) ?? null
      if (!api.current) { setPlain(true); return }
      api.current.setRate(latest.current.perMinute)
      if (pending.current) api.current.spike()
    })
    return () => { live = false; api.current?.destroy(); api.current = null }
  }, [])
  useEffect(() => { if (ref.current && api.current) api.current.setColor(...afterglowColors(ref.current)) }, [finish])
  useEffect(() => { api.current?.setIntensity(afterglowStrength(intensity)) }, [intensity])
  useEffect(() => { api.current?.setRate(perMinute) }, [perMinute])
  useEffect(() => {
    if (spikeAt === undefined || spikeAt === playedSpikeAt) return
    playedSpikeAt = spikeAt
    if (api.current) api.current.spike()
    else pending.current = true
  }, [spikeAt])
  useEffect(() => {
    if (!replay) return
    if (api.current) api.current.spike()
    else pending.current = true
  }, [replay])
  return <canvas ref={ref} className="pulse-afterglow" data-plain={plain || undefined} />
}

export function usePulseBanner() {
  const [value, setValue] = useState(DEFAULT_PULSE_BANNER)
  const [channels, setChannels] = useState<PulseBannerChannels>({})
  const [emotes, setEmotes] = useState<PulseSpikeEmotes>({})
  const [status, setStatus] = useState('')
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const alive = useRef(false)
  const loadRequest = useRef(0)
  const pendingSave = useRef(false)
  const reload = useCallback(async () => {
    const request = ++loadRequest.current
    setReady(false)
    setLoadError(false)
    try {
      const [next, kept, picks] = await Promise.all([getPulseBanner(), getPulseBannerChannels(), getPulseSpikeEmotes()])
      if (alive.current && request === loadRequest.current) { setValue(next); setChannels(kept); setEmotes(picks); setReady(true) }
    } catch {
      if (alive.current && request === loadRequest.current) setLoadError(true)
    }
  }, [])
  useEffect(() => {
    alive.current = true
    void reload()
    const changes = globalThis.chrome?.storage?.onChanged
    const listener = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'sync' && items[PULSE_BANNER_CHANNELS_KEY]) setChannels(normalizePulseBannerChannels(items[PULSE_BANNER_CHANNELS_KEY].newValue))
      if (area === 'sync' && items[PULSE_SPIKE_EMOTES_KEY]) setEmotes(normalizePulseSpikeEmotes(items[PULSE_SPIKE_EMOTES_KEY].newValue))
      if (area !== 'sync' || !items[PULSE_BANNER_KEY]) return
      // A newer synced setting wins over an initial read or retry still in flight.
      loadRequest.current++
      setValue(normalizePulseBanner(items[PULSE_BANNER_KEY].newValue))
      setReady(true)
      setLoadError(false)
    }
    changes?.addListener(listener)
    return () => { alive.current = false; loadRequest.current++; changes?.removeListener(listener) }
  }, [reload])
  /** Resolves to whether it saved; undefined when no write was attempted. */
  async function save(next: PulseBannerPreference): Promise<boolean | undefined> {
    if (!ready || pendingSave.current) return
    pendingSave.current = true
    setSaving(true)
    setStatus('')
    try {
      await setPulseBanner(next)
      if (alive.current) { setValue(normalizePulseBanner(next)); setStatus('Saved') }
      return true
    } catch {
      if (alive.current) setStatus("Couldn't save that. Try again.")
      return false
    } finally {
      pendingSave.current = false
      if (alive.current) setSaving(false)
    }
  }
  /** Keeps a style for one channel (null: that channel follows every channel's style again). */
  const saveChannel = (login: string, mode: PulseBannerMode | null) => saveKept(async () => setChannels(await setPulseBannerChannel(login, mode)))
  /** Keeps a spike emote for one channel (null: none there). */
  const saveEmote = (login: string, pick: SpikeEmotePick | null) => saveKept(async () => setEmotes(await setPulseSpikeEmote(login, pick)))
  async function saveKept(write: () => Promise<void>): Promise<boolean> {
    if (!ready || pendingSave.current) return false
    pendingSave.current = true
    setSaving(true)
    setStatus('')
    try {
      await write()
      if (alive.current) setStatus('Saved')
      return true
    } catch {
      if (alive.current) setStatus("Couldn't save that. Try again.")
      return false
    } finally {
      pendingSave.current = false
      if (alive.current) setSaving(false)
    }
  }
  return { value, channels, emotes, ready, saving, status, save, saveChannel, saveEmote, loadError, reload }
}

/** Keep retry reachable when the setting's controls are paused after a failed read. */
export function PulseBannerLoadError({ onRetry }: { onRetry: () => void }) {
  return <p className="pulse-supporter-detail" role="status" data-emote-rain-load-error>
    Couldn't load your backdrop setting. <button className="pulse-link-btn" type="button" onClick={onRetry}>Try again</button>
  </p>
}

/** The spike a celebration last played for, so a header drawn again mid-spike does not play it twice. */
let celebrated: number | undefined

/**
 * A Supporter's spike emote celebrating: Rain drops it across the header,
 * Burst throws it out from the title, Glow holds one large. With reduced
 * motion it shows still for two seconds. It plays once per spike and ends.
 */
function SpikeCelebration({ at, kind, src }: { at: number; kind: SpikeEmotePick['kind']; src: string }) {
  // A preview (negative `at`) always plays.
  const [fresh] = useState(() => at < 0 || at !== celebrated)
  celebrated = at
  if (!fresh) return null
  const shown = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'still' : kind
  // Spread without randomness: each emote's place, delay and turn come from its index.
  const spread = (i: number, k: number) => (i * 7 + k * 3) % 11 / 10
  const style = (i: number): CSSProperties => shown === 'rain'
    ? { '--x': spread(i, 1), '--delay': `${spread(i, 2) * 0.9}s`, '--d': `${1.4 + spread(i, 3) * 0.7}s`, '--dx': `${spread(i, 4) * 40 - 20}px`, '--rot': `${spread(i, 5) * 100 - 50}deg` } as CSSProperties
    : { '--bx': `${Math.cos(spread(i, 1) * 1.8 - 0.9) * (80 + spread(i, 2) * 140)}px`, '--by': `${Math.sin(spread(i, 1) * 1.8 - 0.9) * (80 + spread(i, 2) * 140) * 0.35}px`, '--delay': `${spread(i, 3) * 0.12}s` } as CSSProperties
  return <div className="pulse-spike-fx" data-kind={shown} aria-hidden="true">
    {Array.from({ length: shown === 'rain' ? 16 : shown === 'burst' ? 12 : 1 }, (_, i) => <img key={i} src={src} alt="" style={shown === 'rain' || shown === 'burst' ? style(i) : undefined} />)}
  </div>
}

/**
 * The header backdrop (Afterglow, Emote rain, Drift or Still) is a Supporter
 * perk. Without verified perks it draws nothing, whatever an older preference
 * saved, and leaves that choice stored so it returns if the person supports
 * again. `finish` colours it; without one it takes the accent. Afterglow
 * follows `perMinute` and plays a spike for each new `spikeAt` or `replay`.
 * With `chat` (the live channel's login) it follows that chat as read on this
 * computer instead, and `celebrate` plays when the picked emote leads a
 * spike; without `chat`, `replay` plays the celebration with `celebrate.src`.
 */
export function PulseBannerBackdrop({ value, perks, finish, paused = false, perMinute, spikeAt, replay, chat, celebrate }: { value: PulseBannerPreference; perks: boolean; finish?: string | null; paused?: boolean; perMinute?: number; spikeAt?: number; replay?: number; chat?: string; celebrate?: SpikeEmotePick & { src?: string } }) {
  const mode = perks ? value.mode : 'off'
  const spike = useChatSpike(chat)
  const seen = useChatSeen(chat)
  const leader = spike?.leader
  const fx = mode === 'off' || !celebrate ? undefined
    : chat ? (spike && leader?.src && leader.name === celebrate.emote ? { at: spike.at, src: leader.src } : undefined)
    : replay && celebrate.src ? { at: -replay, src: celebrate.src } : undefined
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const update = () => { if (document.hidden) setVisible(false) }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting && !document.hidden))
    observer.observe(element)
    const visibility = () => { update(); if (!document.hidden) { observer.unobserve(element); observer.observe(element) } }
    document.addEventListener('visibilitychange', visibility)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', visibility) }
  }, [])
  // The celebration is its own layer after the backdrop, so it plays at full strength whatever the backdrop's intensity.
  return <><div ref={ref} className="pulse-banner-art" data-mode={mode} data-finish={finish ?? undefined} data-running={visible && !paused} aria-hidden="true" style={{ opacity: mode === 'afterglow' ? undefined : value.intensity / 100 }}>
    {mode === 'afterglow'
      ? <AfterglowLine finish={finish} intensity={value.intensity} perMinute={perMinute} spikeAt={seen ? spike?.at : spikeAt} replay={replay} still={paused} chat={chat} />
      : mode !== 'off' && [...ART, ...ART].map((d, index) => <svg key={index} viewBox={mode === 'rain' ? '0 0 64 64' : '0 0 18 18'}
        style={{ '--i': index, left: `${5 + index * 16}%`, top: `${8 + (index * 17) % 78}%`, animationDelay: `${-index * 5.7}s`, animationDuration: `${(mode === 'rain' ? 14 : 24) + index % 3 * 6}s` } as CSSProperties}>{mode === 'rain' ? <Face n={index} /> : <path d={d} />}</svg>)}
  </div>
  {fx && celebrate ? <SpikeCelebration key={fx.at} at={fx.at} kind={celebrate.kind} src={fx.src} /> : null}</>
}

/**
 * The panel title in full settings: one row with a text field, saved on Enter
 * or when the field is left (there is no Save button). The title is lifted out
 * of the row so the sample panel beside the settings shows it as it is typed.
 *
 * Saves run one at a time, so Reset pressed while a blur save is still writing
 * waits for it, then saves the empty title. A failed save puts the stored
 * title back, so the field never ends on a name that is not stored.
 */
export function usePanelTitle() {
  const banner = usePulseBanner()
  const [title, setTitle] = useState(banner.value.title)
  const [saveState, reportSave] = useSaveStatus()
  const latest = useRef(banner)
  latest.current = banner
  const stored = useRef(banner.value.title)
  const queue = useRef(Promise.resolve())
  useEffect(() => { stored.current = banner.value.title; setTitle(banner.value.title) }, [banner.value.title])
  /** Resolves to whether the title is stored (true when nothing changed). */
  function commit(next: string): Promise<boolean> {
    const run = queue.current.then(async () => {
      if (next === stored.current) return true
      const ok = await latest.current.save({ ...latest.current.value, title: next })
      if (ok === undefined) return false
      if (ok) stored.current = next
      reportSave(ok)
      if (!ok) setTitle(stored.current)
      return ok
    })
    queue.current = run.then(() => undefined)
    return run
  }
  return {
    banner,
    title,
    setTitle,
    commit,
    saveState,
    /** Back to the default title ("StreamPulse"). */
    reset(): Promise<boolean> {
      setTitle('')
      return commit('')
    },
  }
}

export type PanelTitle = ReturnType<typeof usePanelTitle>

/** The board's Panel title row: label and hint, the save tick, then the field. */
export function PanelTitleRow({ panelTitle }: { panelTitle: PanelTitle }) {
  const { banner, title, setTitle, commit, saveState } = panelTitle
  const id = useId()
  // "#pulse-background" (the old Background & motion link) lands on this field.
  const input = useRef<HTMLInputElement>(null)
  const landed = useRef(false)
  useEffect(() => {
    if (landed.current || window.location.hash !== '#pulse-background') return
    input.current?.scrollIntoView?.({ block: 'center' })
    // The field is disabled until the stored title loads, and a disabled field takes no focus.
    if (!banner.ready) return
    landed.current = true
    input.current?.focus({ preventScroll: true })
  }, [banner.ready])
  return <form className="pulse-settings-title-form" data-panel-title-row onSubmit={event => { event.preventDefault(); void commit(title) }}>
    <div className="pulse-settings-toggle-row">
      <div>
        <label className="pulse-settings-label" htmlFor={`${id}-title`}>Panel title</label>
        <span className="pulse-settings-hint" id={`${id}-hint`}>Only you see it.</span>
      </div>
      <SaveStatus state={saveState} failure={false} />
      {/* Not disabled while saving: Enter must leave focus in the field. */}
      <input ref={input} id={`${id}-title`} className="pulse-settings-title-input" maxLength={40} placeholder="StreamPulse" value={title} enterKeyHint="done"
        disabled={!banner.ready} aria-describedby={`${id}-hint`}
        onChange={event => setTitle(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void commit(title) } }}
        onBlur={() => void commit(title)} />
      <SaveFailure state={saveState} />
    </div>
    {banner.loadError ? <PulseBannerLoadError onRetry={() => void banner.reload()} /> : null}
  </form>
}
