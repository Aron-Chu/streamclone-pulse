import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePublicHubData } from '../../hooks/usePublicHubData'
import { channelHref, hubChannelName } from '../../lib/hubBusiest'
import type { HubLiveChannel } from '../../lib/publicHub'
import { compact, twitchLivePreviewUrlFresh } from '../../ui/components/analytics/hubFormat'
import { HubV5Avatar } from '../../ui/components/hub/v5/HubV5Avatar'
import { HubV5SearchBox } from '../../ui/components/hub/v5/HubV5SearchBox'
import { searchListState } from '../../ui/components/hub/v5/hubSearchChoice'
import { channelsByViewers, hubAvatarTone, hubCategoryArt, hubSearchEmotes, hubSearchGames, whereChatIs } from '../../ui/components/hub/v5/hubV5Model'
import { createHubV5SearchStore, HubV5SearchContext } from '../../ui/components/hub/v5/hubV5SearchStore'
import { useLiveNowShown } from '../../ui/components/landing/landingShared'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { ResilientImage } from '../../ui/components/ResilientImage'
import '../../ui/components/landing/landing.css' // how the home page's search box and its list look
import './not-found.css'

const NO_LIVE: readonly HubLiveChannel[] = []
const CARDS = 4

function LiveCard({ channel }: { channel: HubLiveChannel }) {
  const name = hubChannelName(channel)
  return <li>
    <Link className="nf-card" to={channelHref(channel)}>
      <ResilientImage className="nf-pic" src={twitchLivePreviewUrlFresh(channel.login, 440, 248)} alt="" width={440} height={248} decoding="async" referrerPolicy="no-referrer"
        fallback={<span className="nf-pic" style={{ background: hubAvatarTone(channel.login) }} />} />
      <span className="nf-who">
        <HubV5Avatar login={channel.login} name={channel.displayName} src={channel.profileImageUrl} size={32} />
        <span className="nf-words">
          <b>{name}</b>
          <span>{channel.category ? <><span className="nf-game">{channel.category}</span><span className="nf-dot"> · </span></> : null}<span className="nf-watching">{compact(channel.viewers)} watching</span></span>
        </span>
      </span>
    </Link>
  </li>
}

/** An address with no page: search, four streams live now, and two ways on (pick 5A, 31 Dec). The build serves it as 404.html. */
export default function NotFound() {
  const hub = usePublicHubData({ pollMs: 0, activityWindow: '30m', projection: 'tickers' })
  const { data } = hub
  const live = data?.liveChannels ?? NO_LIVE
  const games = useMemo(() => hubSearchGames(whereChatIs(live, undefined, '30m'), hubCategoryArt(data?.livePulseMoments ?? [])), [live, data?.livePulseMoments])
  const emotes = useMemo(() => hubSearchEmotes([{ topEmotes: data?.topEmotes }]), [data?.topEmotes])
  const [store] = useState(createHubV5SearchStore)
  // The home page's rule: only an answer read just now says who is live. A Kick channel has no page to open yet.
  const list = searchListState(hub)
  const fresh = Boolean(data) && hub.loadSource === 'full' && hub.hubEndpointOk && !hub.error
  const shown = useLiveNowShown(fresh, data, hub.dataAsOf)
  const cards = useMemo(() => channelsByViewers(live).filter((channel) => channel.platform !== 'kick').slice(0, CARDS), [live])
  // `shown` follows `fresh` a render later; the row waits for it instead of leaving and coming back.
  const [settled, setSettled] = useState(false)
  useEffect(() => setSettled(fresh), [fresh])
  const waiting = fresh ? !settled && cards.length > 0 : !hub.error && (hub.loading || hub.refreshing || list === 'loading')
  const row = waiting || (shown && cards.length > 0)

  return (
    <PublicLayout>
      <article className="public-document nf" data-testid="not-found">
        <h1>There’s no page here</h1>
        <p className="page-lede">Looking for a streamer? {row ? 'Search for them, or open one that’s live.' : 'Search for them.'}</p>
        <HubV5SearchContext.Provider value={store}>
          <div className="sl-search"><HubV5SearchBox live={live} variant="hero" games={games} emotes={emotes} list={list} /></div>
        </HubV5SearchContext.Provider>
        {row ? <section className="nf-live" aria-labelledby="nf-live" aria-busy={waiting}>
          <h2 id="nf-live">Live now</h2>
          <ul>{waiting
            ? Array.from({ length: CARDS }, (_, at) => <li key={at} className="nf-card nf-wait" aria-hidden="true"><span className="nf-pic" /><span className="nf-who" /></li>)
            : cards.map((channel) => <LiveCard key={channel.login} channel={channel} />)}</ul>
        </section> : null}
        <p className="public-document__actions">
          <Link to="/analytics">Open the Hub</Link>
          <Link to="/help">Help</Link>
        </p>
      </article>
    </PublicLayout>
  )
}
