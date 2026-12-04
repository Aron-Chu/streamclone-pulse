import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { buildAnalyticsHref } from '../../lib/analyticsLinks'
import recaps from '../../generated/recap-page-list.json'
import './streamer-chat-stats.css'

interface FeaturedStreamer {
  name: string
  login: string
  handleLabel?: string
}

const reviewedChannels = (recaps as ReadonlyArray<{ path: string; heading: string; channelName?: string }>)
  .filter(page => page.channelName)

export function ReviewedChannelStatsLinks() {
  if (!reviewedChannels.length) return null
  return <nav aria-label="Reviewed channel stats"><ul className="streamer-chat-stats__samples">
    {reviewedChannels.map(page => <li key={page.path}><Link to={page.path}>{page.heading}</Link></li>)}
  </ul></nav>
}

/** Curated channels with measured history. Alphabetical, not a search-volume ranking. */
const STREAMERS: readonly FeaturedStreamer[] = [
  { name: 'AdinRoss', login: 'adinross' },
  { name: 'Asmongold', login: 'zackrawrr', handleLabel: 'zackrawrr' },
  { name: 'Auronplay', login: 'auronplay' },
  { name: 'Caedrel', login: 'caedrel' },
  { name: 'CaseOh', login: 'caseoh_' },
  { name: 'Cinna', login: 'cinna' },
  { name: 'HasanAbi', login: 'hasanabi' },
  { name: 'Ibai', login: 'ibai' },
  { name: 'IShowSpeed', login: 'ishowspeed' },
  { name: 'JasonTheWeen', login: 'jasontheween' },
  { name: 'Jynxzi', login: 'jynxzi' },
  { name: 'KaiCenat', login: 'kaicenat' },
  { name: 'Lacy', login: 'lacy' },
  { name: 'Marlon', login: 'marlon' },
  { name: 'ohnePixel', login: 'ohnepixel' },
  { name: 'Pokimane', login: 'pokimane' },
  { name: 'Rubius', login: 'rubius' },
  { name: 'StableRonaldo', login: 'stableronaldo' },
  { name: 'TheBurntPeanut', login: 'theburntpeanut' },
  { name: 'xQc', login: 'xqc' },
]

/** A channel the Hub's live list confirms live (its 500 most-watched): the front page passes them in. */
export interface StreamerChatStatsLive {
  login: string
  category?: string
  viewers: number
  profileImageUrl?: string
}

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K` : String(Math.round(n)))
// The prerender has no window, and reduced motion shows the end state.
const calm = () => typeof window === 'undefined' || typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
// The prerender renders this list (scripts/prerender.mjs), where a layout effect warns and does nothing.
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * `browse` adds the "Browse the Hub" link; the hub itself leaves it off, as a link to the page it is on.
 *
 * `live` (front accuracy board N1, 1 Dec; it replaced the 29 Nov S1 Live now cards): the front page's Hub answer.
 * A name it confirms live gets a red dot and, at the end of its line, the viewer count, like Twitch's sidebar. The
 * count hides where the column is too narrow for it, so no row grows. The rest show nothing (the Hub covers only its
 * 500 most-watched, so they are not known to be offline). The list stays as it is: same order, same place, every
 * name a link from the first paint.
 */
export function StreamerChatStats({ browse = true, live }: { browse?: boolean; live?: readonly StreamerChatStatsLive[] | null } = {}) {
  const liveNow = useMemo(() => {
    const byLogin = new Map((live ?? []).map((c) => [c.login.toLowerCase(), c]))
    return STREAMERS.flatMap((s) => {
      const channel = byLogin.get(s.login)
      return channel ? [{ streamer: s, channel }] : []
    }).sort((a, b) => (b.channel.viewers || 0) - (a.channel.viewers || 0))
  }, [live])
  const viewersOf = useMemo(() => new Map(liveNow.map((x) => [x.streamer.login, x.channel.viewers || 0])), [liveNow])
  const shown = liveNow.length > 0

  // Motion: once the section is on screen, the dots pop in down the list and each count fades in with its dot.
  // Until then they wait unseen; nothing in the list moves.
  const section = useRef<HTMLElement>(null)
  const [seen, setSeen] = useState(false)
  const played = useRef(false)
  const waiting = shown && !seen && !calm()
  useEffect(() => {
    const el = section.current
    if (!shown || seen || !el || calm()) return
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setSeen(true)
    }, { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [shown, seen])
  useClientLayoutEffect(() => {
    const el = section.current
    if (!shown || !seen || played.current || !el || calm()) return
    played.current = true
    el.querySelectorAll('.streamer-chat-stats__ldot').forEach((dot, i) => dot.animate?.(
      [{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1.5)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }],
      { duration: 380, delay: 150 + i * 80, easing: EASE, fill: 'backwards' }))
    el.querySelectorAll('.streamer-chat-stats__cnt').forEach((count, i) => count.animate?.(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 380, delay: 150 + i * 80, easing: EASE, fill: 'backwards' }))
  }, [shown, seen])

  return (
    <section id="streamer-chat-stats" className="streamer-chat-stats" aria-labelledby="streamer-chat-stats-title" ref={section} data-live-wait={waiting ? '' : undefined}>
      <div className="streamer-chat-stats__header">
        <div>
          <h2 id="streamer-chat-stats-title">Twitch chat stats by streamer</h2>
          <p className="streamer-chat-stats__intro">
            Find chat activity, top emotes and reaction moments in broadcasts we’ve tracked.
            Choose a streamer to explore their available Twitch history.
          </p>
        </div>
        {browse ? <Link className="streamer-chat-stats__browse" to="/analytics">Browse the Hub <span aria-hidden="true">→</span></Link> : null}
      </div>
      <ul className="streamer-chat-stats__list">
        {STREAMERS.map(({ name, login, handleLabel }) => {
          const viewers = viewersOf.get(login)
          return (
          <li key={login}>
            <Link to={buildAnalyticsHref({ login })}>
              <span className="streamer-chat-stats__name">
                {viewers !== undefined ? <span className="streamer-chat-stats__ldot" aria-hidden="true" /> : null}
                {name}
                {viewers !== undefined ? <span className="streamer-chat-stats__sr">, live now, {compact(viewers)} watching</span> : null}
                {handleLabel ? <small>{handleLabel}</small> : null}
              </span>
              {viewers !== undefined ? <span className="streamer-chat-stats__cnt" aria-hidden="true">{compact(viewers)}</span> : null}
              <span className="streamer-chat-stats__arrow" aria-hidden="true">→</span>
            </Link>
          </li>
          )
        })}
      </ul>
      <p className="streamer-chat-stats__note">Measured broadcasts only. Availability and coverage vary by stream. <Link to="/guides/find-twitch-moments#data-details">How the stats are measured</Link></p>
    </section>
  )
}
