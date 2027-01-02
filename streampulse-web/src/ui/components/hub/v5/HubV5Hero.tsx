/**
 * The Hub's top (sides 2, 1 Jan 2027): a wall of live streams, tilted and drifting (HubV5Wall), with one box in the
 * middle of it: what the page is, a white search field (HubV5SearchBox), a line of live channels to try, and the
 * extension as one quiet line (HubV5ExtBar). Once the field scrolls under the top bar the bar shows its own box
 * (HubV5DockSearch), and once the extension bar leaves the screen it shows its install button; this sets both in the
 * hub search store. / and Ctrl/⌘K focus whichever box is on show.
 */
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { HubLiveChannel } from '../../../../lib/publicHub'
import type { HubSearchEmote, HubSearchGame } from './hubV5Model'
import { HubV5Avatar } from './HubV5Avatar'
import { HubV5CameFrom } from './HubV5CameFrom'
import { HubV5ExtBar } from './HubV5ExtBar'
import { HubV5SearchBox } from './HubV5SearchBox'
import type { SearchListState } from './hubSearchChoice'
import { channelHref, channelsByViewers, formatHubInt } from './hubV5Model'
import { useHubV5SearchStore } from './hubV5SearchStore'
import { HubV5Wall } from './HubV5Wall'

/**
 * The Try row shows the names that fit on one line: the rest wrap under it, and here they leave the page for the eye,
 * the Tab key and screen readers alike. Read after layout (a resize observer answers before paint), so it costs no
 * layout of its own.
 */
function useOneLine(names: readonly unknown[]) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const row = ref.current
    if (!row || typeof ResizeObserver === 'undefined') return undefined
    const chips = [...row.querySelectorAll<HTMLElement>('.hv5-hero-chip')]
    const ro = new ResizeObserver(() => {
      const tops = chips.map((chip) => chip.offsetTop)
      chips.forEach((chip, i) => { chip.style.visibility = tops[i]! > tops[0]! + 8 ? 'hidden' : '' })
    })
    for (const el of [row, ...chips]) ro.observe(el)
    return () => ro.disconnect()
  }, [names])
  return ref
}

/** The bottom of the sticky top bar, which the hero's field and extension bar scroll under. */
function barBottom(): number {
  return Math.round(document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0)
}

/**
 * `games` and `emotes`: what the search offers besides channels (3A).
 * `waiting`: the hub's first answer is still on its way, so the Try row keeps its room and nothing below moves when it lands.
 * `skip`: the channel Live wire leads with, which the wall then leaves out. The All / Twitch / Kick switch and
 * Show my Twitch follows sit in Busiest now's header.
 */
export function HubV5Hero({ live, windowKey, platformSwitch, games, emotes, list, waiting = false, skip }: { live: readonly HubLiveChannel[]; windowKey?: string; platformSwitch?: ReactNode; games?: readonly HubSearchGame[]; emotes?: readonly HubSearchEmote[]; list?: SearchListState; waiting?: boolean; skip?: string | null }) {
  const store = useHubV5SearchStore()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  const extRef = useRef<HTMLDivElement>(null)

  // Docked once the field's bottom is above the bar's; the extension bar counts as on screen while
  // any of it shows below the bar. Watched against the bar's height, again whenever it changes.
  useEffect(() => {
    const field = fieldRef.current
    const promo = extRef.current
    if (!field || typeof IntersectionObserver === 'undefined') return undefined
    let io: IntersectionObserver | null = null
    let barH = -1
    const watch = () => {
      const h = barBottom()
      if (h === barH) return
      barH = h
      io?.disconnect()
      io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === field) store.set({ docked: !entry.isIntersecting && entry.boundingClientRect.bottom <= barH + 1 })
          else store.set({ promoVisible: entry.isIntersecting })
        }
      }, { rootMargin: `${-barH}px 0px 0px 0px` })
      io.observe(field)
      if (promo) io.observe(promo)
    }
    watch()
    const bar = document.querySelector('.site-header')
    const ro = bar && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(watch) : null
    if (bar) ro?.observe(bar)
    return () => {
      io?.disconnect()
      ro?.disconnect()
      store.set({ docked: false, promoVisible: true })
    }
  }, [store])

  // / and Ctrl/⌘K focus the box on show: the bar's once docked (opening its row when narrow), else the hero's.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const inField = Boolean(target && (/INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable))
      const cmdK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k'
      const slash = event.key === '/' && !inField && !event.metaKey && !event.ctrlKey && !event.altKey
      if (!cmdK && !slash) return
      event.preventDefault()
      const { inputs } = store
      const dock = store.get().docked ? inputs.dock : null
      if (dock && !dock.getClientRects().length) inputs.openDock?.()
      const input = dock ?? inputs.hero
      input?.focus()
      input?.select()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [store])

  const tryChannels = useMemo(() => channelsByViewers(live).slice(0, 5), [live])
  const tryRef = useOneLine(tryChannels)

  return (
    <header className="hv5-mast hwl-top">
      <HubV5Wall live={live} windowKey={windowKey} skip={skip} />
      <div className="hwl-box">
        <HubV5CameFrom onDismiss={() => titleRef.current?.focus()} />
        {/* tabIndex -1: where focus lands when the came-from note above is closed */}
        <h1 className="hv5-hero-h" ref={titleRef} tabIndex={-1}>Live chat stats for Twitch and Kick</h1>
        <p className="hv5-hero-sub">See who’s busiest, which emotes are winning and when chat spiked.</p>
        <div className="hv5-hero-field" ref={fieldRef}>
          <HubV5SearchBox live={live} variant="hero" games={games} emotes={emotes} list={list} platform={platformSwitch ? 'Twitch' : undefined} />
        </div>
        {tryChannels.length ? (
          <p className="hv5-hero-try" ref={tryRef}>
            <span className="hv5-hero-tl">Try</span>
            {tryChannels.map((c) => (
              <Link
                key={c.login}
                className="hv5-hero-chip"
                to={channelHref(c)}
              >
                <HubV5Avatar login={c.login} name={c.displayName} src={c.profileImageUrl} size={24} />
                {/* The name is the visible name, then what is only seen in the picture: label in name (WCAG 2.5.3). */}
                <span>{c.displayName || c.login}</span>
                <span className="hv5-vh">, live, {formatHubInt(c.viewers || 0)} viewers</span>
              </Link>
            ))}
          </p>
        ) : waiting ? (
          // Keeps the chips' room while the first answer loads (hub-v5.css), so they land without a shift.
          <p className="hv5-hero-try" data-wait="" aria-hidden="true" />
        ) : null}
        <HubV5ExtBar ref={extRef} />
      </div>
    </header>
  )
}
