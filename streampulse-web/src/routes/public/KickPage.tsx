/** /kick: who has the most chat on Kick, of the channels we count. Ranked by chat, because we have no viewer history for Kick. */
import { useRef, useState, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { fetchKickList, fetchKickRanking, quarterBars, type KickRanked, type KickWindow } from '../../lib/kickPages'
import { fetchPublicHubBase } from '../../lib/publicHub'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { count, short } from './dataPageParts'
import { DayGraph, KickLink, KickMark, ordinal, useKickRead, Waiting } from './kickParts'
import { Crumbs, FindBox, MiniBars, Share } from './wideParts'

const WINDOWS: [KickWindow, string][] = [['24h', '24 hours'], ['7d', '7 days'], ['30d', '30 days']]
const FIRST = 10, MORE = 400, FOUND = 20
/** From here up a channel is busier than usual; below it, the difference is ordinary. */
const BUSIER = 1.5

/** The Hub's own 24-hour Kick count, as bars on the day it covers. */
async function fetchKickDay(signal: AbortSignal) {
  const { data, hubEndpointOk } = await fetchPublicHubBase(signal, '24h')
  const { kick, points } = data.activity
  if (!hubEndpointOk || !kick || !points.length) throw new Error('No Kick activity')
  const step = kick.bucketMinutes * 60_000
  const closed = points.filter((point) => point.bucketComplete !== false)
  const start = closed[0]?.t ?? points[0]!.t, end = (closed[closed.length - 1]?.t ?? start) + step
  return { channels: kick.channels, complete: kick.complete, bars: quarterBars(kick.points.filter((point) => point.t >= start && point.t < end), start, end, kick.bucketMinutes) }
}

function Ranked({ row, place, most }: { row: KickRanked; place: number; most: number }) {
  const gaps = row.days.filter((day) => day === null).length
  return <li className={place === 1 ? 'is-first' : undefined}><span className="wp-place">{place}</span><KickLink slug={row.slug} name={row.name} />
    <MiniBars values={row.days} /><Share of={most ? row.chat / most : 0} /><span className="wp-value">{short(row.chat)}<span className="usual-sr"> messages{gaps > 0 && `, ${gaps} of the last ${row.days.length} days without a full count`}</span></span></li>
}

export default function KickPage() {
  const [window, setWindow] = useState<KickWindow>('7d')
  const [shown, setShown] = useState(FIRST)
  const [find, setFind] = useState('')
  const listRef = useRef<HTMLOListElement>(null), findRef = useRef<HTMLInputElement>(null)
  const list = useKickRead('list', fetchKickList)
  const ranking = useKickRead(window, (signal) => fetchKickRanking(window, signal))
  const day = useKickRead('day', fetchKickDay)

  const ranked = ranking.data?.channels ?? []
  const total = list.data?.total ?? (ranked.length || null)
  const names = new Map(ranked.map((row) => [row.slug, row.name]))
  const recent = (list.data?.channels ?? []).filter((row) => row.chatPerMin).sort((a, b) => b.chatPerMin! - a.chatPerMin!)
  const busier = ranked.filter((row) => (row.timesUsual ?? 0) >= BUSIER).sort((a, b) => b.timesUsual! - a.timesUsual!)
  // A pasted kick.com address or an @name is looked up by the name in it.
  const wanted = find.trim().toLowerCase().replace(/^(https?:\/\/)?(www\.)?kick\.com\//, '').replace(/^@/, '').replace(/[/?#].*$/, '')
  const periodOf = (name?: KickWindow) => WINDOWS.find(([key]) => key === name)?.[1]
  // Every channel we count can be found, ranked or not.
  const found = wanted ? [
    ...ranked.map((row, index) => ({ slug: row.slug, name: row.name, said: `${ordinal(index + 1)}, ${short(row.chat)} messages in ${periodOf(ranking.data?.window)}` })),
    ...(list.data?.channels ?? []).filter((row) => !names.has(row.slug)).map((row) => ({ slug: row.slug, name: row.slug, said: row.chatPerMin ? `${count(Math.round(row.chatPerMin))} a minute` : 'No recent count' })),
  ].filter((row) => `${row.slug} ${row.name}`.toLowerCase().includes(wanted)) : []
  const said = !wanted ? '' : found.length > FOUND ? `${count(found.length)} channels found. These are the first ${FOUND}, so keep typing to narrow it down.`
    : found.length ? `${found.length} ${found.length > 1 ? 'channels' : 'channel'} found.` : list.busy || ranking.busy ? 'Loading…'
      : list.failed || ranking.failed ? 'We couldn’t load every channel, so we can’t say if we count that one.' : `We don’t count a Kick channel by that name.${total ? ` We count ${count(total)} channels, not all of them.` : ''}`
  const next = Math.min(ranked.length, shown + MORE)
  const showMore = () => {
    flushSync(() => setShown(next))
    listRef.current?.children[shown]?.querySelector('a')?.focus({ preventScroll: true })
  }
  const showFewer = (event: MouseEvent<HTMLButtonElement>) => {
    const button = event.currentTarget
    flushSync(() => setShown(FIRST))
    button.scrollIntoView({ block: 'center' })
  }

  return <PublicLayout><article className="wp wp--kick">
    <Crumbs links={[['/', 'Home'], ['/analytics', 'Hub']]} here="Kick" />
    <KickMark />
    <h1>Top Kick streamers by chat</h1>
    <p className="wp-say wp-lead">{ranked[0] && ranking.data && <><b>{ranked[0].name}</b> leads the last {periodOf(ranking.data.window)} with {short(ranked[0].chat)} messages.</>}</p>
    <FindBox label="Find a Kick streamer" value={find} onChange={setFind} inputRef={findRef} />
    <p className="wp-note wp-sub wp-found" role="status">{said}</p>
    {list.data && !list.data.countingNow && <p className="wp-note wp-sub" role="status">We haven’t counted any Kick chat in the last few minutes, so recent numbers are missing.</p>}

    {wanted ? <section className="wp-box wp-gap--small"><h2>Channels we count</h2>
      {found.length > 0 && <ol className="wp-rows wp-list">{found.slice(0, FOUND).map((row) => <li key={row.slug}><KickLink slug={row.slug} name={row.name} /><span className="wp-n">{row.said}</span></li>)}</ol>}
      <button type="button" className="wp-more" onClick={() => { setFind(''); findRef.current?.focus() }}>Clear search</button>
    </section> : <>
      <div className="wp-grid wp-grid--rank">
        <section className="wp-box"><div className="wp-head wp-head--switch"><h2>Most chat</h2>
          <div className="wp-switch" role="group" aria-label="Period">{WINDOWS.map(([key, label]) => <button key={key} type="button" aria-pressed={key === window} onClick={() => setWindow(key)}>{label}</button>)}</div></div>
          {ranking.failed || !ranking.data ? <Waiting read={ranking} what="the ranking" room="rank" /> : ranked.length === 0 ? <p className="wp-note">No chat counted in this time.</p> : <>
            <p className="wp-rank-head" aria-hidden="true"><span>Last 7 days</span><span>Messages</span></p>
            <ol ref={listRef} className="wp-rows wp-rank" aria-busy={ranking.busy}>{ranked.slice(0, shown).map((row, index) => <Ranked key={row.slug} row={row} place={index + 1} most={ranked[0]!.chat} />)}</ol>
            {ranked.slice(0, shown).some((row) => row.days.includes(null)) && <p className="wp-key"><span><i />No full count</span></p>}
            {ranked.length > FIRST && <button type="button" className="wp-more" onClick={shown < ranked.length ? showMore : showFewer}>{shown >= ranked.length ? 'Show fewer' : next === ranked.length ? `Show all ${count(ranked.length)} channels` : `Show ${MORE} more`}</button>}
          </>}
        </section>
        <div className="wp-stack">
          <section className="wp-box"><h2>Busiest recently</h2><p className="wp-small">Average of up to the last 35 minutes</p>
            {!list.data ? <Waiting read={list} what="this list" room="list" /> : recent.length === 0 ? <p className="wp-note">No recent count.</p>
              : <ol className="wp-rows wp-list">{recent.slice(0, 6).map((row) => <li key={row.slug}><KickLink slug={row.slug} name={names.get(row.slug) ?? row.slug} /><span className="wp-n">{count(Math.round(row.chatPerMin!))} a minute</span></li>)}</ol>}
          </section>
          {busier.length > 0 && <section className="wp-box"><h2>Busier than usual</h2><p className="wp-small">Against each channel’s own usual</p>
            <ol className="wp-rows wp-list">{busier.slice(0, 6).map((row) => <li key={row.slug}><KickLink slug={row.slug} name={row.name} /><span className="wp-n is-up">{row.timesUsual!.toFixed(1)}× usual</span></li>)}</ol>
          </section>}
        </div>
      </div>
      <section className="wp-box wp-gap--small"><div className="wp-head"><h2>Kick chat, last 24 hours</h2>{day.data && <span>{count(day.data.channels)} channels</span>}</div>
        {day.data ? <DayGraph bars={day.data.bars} label="Kick chat over the last 24 hours" gap="Not recorded" note={!day.data.complete && 'Some messages may be missing'} /> : <Waiting read={day} what="the graph" room="graph" />}
      </section>
    </>}
    <p className="wp-foot">Ranked by chat messages, not viewers. We have no viewer history for Kick. {total ? `We count chat in ${count(total)} Kick channels, not all of them.` : 'We count some Kick channels, not all of them.'} Minutes we missed aren’t in a total, so the real number may be higher.</p>
  </article></PublicLayout>
}
