/** /kick/<channel>: one Kick channel's chat. Chat only: we don't know when a Kick stream started, ended or what it was. */
import { useParams } from 'react-router-dom'
import { fetchKickChannel, fetchKickList, fetchKickRanking, KICK_SLUG, quarterBars, recentRate } from '../../lib/kickPages'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { count, short } from './dataPageParts'
import { dayAndTime, DayGraph, KickLink, KickMark, ordinal, useKickRead, Waiting, weekday } from './kickParts'
import NotFound from './NotFound'
import { Crumbs, ExtensionBar, Share } from './wideParts'

function Channel({ slug }: { slug: string }) {
  const channel = useKickRead(slug, (signal) => fetchKickChannel(slug, signal))
  const ranking = useKickRead('7d', (signal) => fetchKickRanking('7d', signal))
  const list = useKickRead('list', fetchKickList)
  // The last channel's numbers never stand under this one's name.
  const data = channel.busy || channel.failed ? undefined : channel.data
  const unread = channel.failed ? 'Couldn’t load' : '…'
  const ranked = ranking.data?.channels ?? []
  const at = ranked.findIndex((row) => row.slug === slug)
  const own = at < 0 ? null : ranked[at]!
  const name = own?.name ?? slug
  const total = list.data?.total ?? ranked.length
  const top = data?.minutes.reduce((best, minute) => minute.chat > best.chat ? minute : best, { t: 0, chat: 0 })
  const recent = data ? recentRate(data) : null
  const mostInADay = Math.max(0, ...(own?.days ?? []).map((value) => value ?? 0))
  const from = Math.max(0, Math.min(at - 2, ranked.length - 5))
  const openOnKick = <a className="wp-more" href={`https://kick.com/${slug}`} target="_blank" rel="noopener noreferrer">Open on Kick<span className="usual-sr"> (opens in a new tab)</span></a>

  return <PublicLayout><article className="wp wp--kick">
    <Crumbs links={[['/', 'Home'], ['/analytics', 'Hub'], ['/kick', 'Kick']]} here={name} />
    <KickMark />
    <h1>{name} Kick stats</h1>
    {data === null ? <>
      <p className="wp-say">We don’t count this Kick channel.</p>
      <p className="wp-note wp-sub">{total ? `We count chat in ${count(total)} Kick channels, not all of them.` : 'We count some Kick channels, not all of them.'} This doesn’t say whether Kick has a channel by this name.</p>
      <p><a className="wp-more" href="/kick">See the channels we count</a></p>
    </> : <>
      <p className="wp-say wp-lead">{own && <>{ordinal(at + 1)} of {count(ranked.length)} Kick channels by chat, with {short(own.chat)} messages in 7 days.</>}</p>
      {data && !data.countingNow && <p className="wp-note wp-sub" role="status">We haven’t counted any Kick chat in the last few minutes, so recent numbers are missing.</p>}
      <div className="wp-grid wp-grid--two">
        <section className="wp-box"><div className="wp-head"><h2>Chat, last 24 hours</h2>{openOnKick}</div>
          {data ? <DayGraph quiet bars={quarterBars(data.minutes, data.start, data.end)} label={`${name}, chat over the last 24 hours`} gap="No chat counted" note={data.partlyMinutes > 2 && 'Some messages may be missing'} /> : <Waiting read={channel} what="this channel" room="graph" />}
        </section>
        <section className="wp-box"><h2>At a glance</h2><dl className="wp-facts">
          <div><dt>Recent chat<small>average of up to 35 minutes</small></dt><dd>{!data ? unread : recent === null ? 'No recent count' : `${count(Math.round(recent))} a minute`}</dd></div>
          {own?.timesUsual !== undefined && recent !== null && <div><dt>Against usual</dt><dd>{own.timesUsual.toFixed(1)}×</dd></div>}
          {own && <div><dt>Messages in 7 days</dt><dd>{count(own.chat)}</dd></div>}
          <div><dt>Busiest minute<small>in the last 24 hours</small></dt><dd>{!data ? unread : top?.chat ? <>{count(top.chat)} messages<small>on {dayAndTime(top.t)}</small></> : 'None counted'}</dd></div>
        </dl></section>
      </div>
      {!own && <section className="wp-box wp-gap--small"><h2>Its place on the list</h2>{ranking.data
        ? <><p className="wp-note wp-sub">It isn’t on the 7-day list.</p><a className="wp-more" href="/kick">See the whole list</a></> : <Waiting read={ranking} what="its place on the list" room="list" />}</section>}
      {own && ranking.data && <div className="wp-grid wp-grid--half">
        <section className="wp-box"><h2>Day by day</h2>
          <ol className="wp-rows wp-days7">{ranking.data.days.map((day, index) => {
            const value = own.days[index] ?? null
            return <li key={day}><span className="wp-n">{weekday(day)}</span>{value === null ? <span className="wp-n">No full count</span> : <Share of={mostInADay ? value / mostInADay : 0} />}<span className="wp-value">{value === null ? '' : short(value)}</span></li>
          })}</ol><p className="wp-small">Chat messages on each UTC day</p></section>
        <section className="wp-box"><h2>Near it on the list</h2>
          <ol className="wp-rows wp-list">{ranked.slice(from, from + 5).map((row, index) => <li key={row.slug} aria-current={row.slug === slug || undefined}>{row.slug === slug ? <b>{from + index + 1}. {row.name}</b> : <KickLink slug={row.slug} name={`${from + index + 1}. ${row.name}`} />}<span className="wp-n">{short(row.chat)}</span></li>)}</ol>
          <a className="wp-more" href="/kick">See the whole list</a></section>
      </div>}
    </>}
    <ExtensionBar title="Watch on Twitch too?" cta="kick-page-install">StreamPulse is a free browser extension. It shows the same chat numbers beside Twitch.</ExtensionBar>
    <p className="wp-foot">These are chat messages, not viewers. We have no viewer history for Kick, and no chat here can mean a quiet channel or minutes we didn’t record.</p>
  </article></PublicLayout>
}

export default function KickChannelPage() {
  const slug = (useParams().slug ?? '').toLowerCase()
  return KICK_SLUG.test(slug) ? <Channel slug={slug} /> : <NotFound />
}
