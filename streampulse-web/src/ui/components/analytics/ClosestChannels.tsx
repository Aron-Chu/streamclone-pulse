/** Under "StreamPulse hasn't recorded kai_cenatt yet": the one or two channels we do have with nearly that name. */
import { Link } from 'react-router-dom'
import { usePublicHubData } from '../../../hooks/usePublicHubData'
import { nearestChannels, RECAP_CHANNELS, sameName } from '../../../lib/channelNames'
import { channelHref, hubChannelName } from '../../../lib/hubBusiest'

export function ClosestChannels({ login }: { login: string }) {
  // The header search's own small read of the live channels, once.
  const { data } = usePublicHubData({ pollMs: 0, activityWindow: '30m', projection: 'tickers' })
  const live = (data?.liveChannels ?? []).map((channel) => ({ login: channel.login, displayName: hubChannelName(channel), href: channelHref(channel) }))
  const known = [...live, ...RECAP_CHANNELS.filter((recap) => !live.some((channel) => channel.login === recap.login))]
    .filter((channel) => channel.login !== login)
  const same = known.filter((channel) => sameName(channel, login)).slice(0, 2)
  const near = same.length ? same : nearestChannels(known, login)
  if (!near.length) return null
  return (
    <p data-closest-channels="" className="mt-5 text-sm font-semibold leading-6 text-zinc-300">
      Did you mean{' '}
      {near.map((channel, i) => (
        <span key={channel.login}>
          {i ? ' or ' : ''}
          <Link to={channel.href} className="inline-block py-2.5 text-violet-300 underline underline-offset-2 hover:text-violet-200">{channel.displayName}</Link>
        </span>
      ))}
      ?
    </p>
  )
}
