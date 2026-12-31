/**
 * What Enter opens in the search box, worked out in one place so the box can
 * show it before the key is pressed: the row the reader moved to, else the
 * exact name, else the same name spaced another way, else the channel the typed
 * text starts, else the typed login's own page. While an answer that could change that is still on its way
 * the choice is "wait", never a guess.
 */
import type { HubLiveChannel } from '../../../../lib/publicHub'
import { buildAnalyticsHref } from '../../../../lib/analyticsLinks'
import type { ChannelLookup } from '../../../../lib/channelLookup'
import { looseName, sameName, type RecapChannel } from '../../../../lib/channelNames'
import { channelAddress, opensChannel } from '../../../../lib/channelRoute'
import { providerKey } from '../../../../lib/hubProviderKey'
import { isPlausibleTwitchLogin } from '../../../../lib/normalizeTwitchLogin'
import { SITE_FOOTER_ITEMS, SITE_NAV_ITEMS } from '../../../../lib/siteNav'
import { channelHref, hubEmoteHref, hubGameHref, typedLogin, type HubSearchEmote, type HubSearchGame } from './hubV5Model'

export type SearchOption =
  | { kind: 'channel'; key: string; href: string; channel: HubLiveChannel; near?: boolean }
  /** A channel with a recap that is not in the live list. `near` on either: offered for a typo, not matched. */
  | { kind: 'recap'; key: string; href: string; channel: RecapChannel; near?: boolean }
  | { kind: 'login'; key: string; href: string; login: string; lookup: ChannelLookup | null }
  /** A page of the site whose name, typed, can't open as a channel ("moments"). */
  | { kind: 'page'; key: string; href: string; label: string }
  | { kind: 'game'; key: string; href: string; game: HubSearchGame }
  | { kind: 'emote'; key: string; href: string; emote: HubSearchEmote }

/** Where the list of live channels stands: an empty list still loading is not "nothing matches". */
export type SearchListState = 'loading' | 'ready' | 'failed'

export type SearchChoice = { state: 'row'; key: string } | { state: 'wait' } | { state: 'none' }

export function loginHref(login: string, lookup: ChannelLookup | null): string {
  return buildAnalyticsHref({ login, streamId: lookup?.state === 'recorded' ? lookup.stream.streamId : undefined })
}

const isRecap = (channel: HubLiveChannel | RecapChannel): channel is RecapChannel => 'href' in channel

/** One key per destination, so a row the reader moved to stays theirs when the list reorders or the channel goes live. */
export function searchOptions({ channels, recaps = [], login, lookup, games, emotes, near = [] }: {
  channels: readonly HubLiveChannel[]
  /** Channels with a recap that the text matches and the live list doesn't hold. */
  recaps?: readonly RecapChannel[]
  /** A plausible login no live row is. */
  login: string | null
  lookup: ChannelLookup | null
  games: readonly HubSearchGame[]
  emotes: readonly HubSearchEmote[]
  /** The nearest names to a typo. */
  near?: readonly (HubLiveChannel | RecapChannel)[]
}): SearchOption[] {
  const page = login && channelAddress(login) !== 'channel' ? [...SITE_NAV_ITEMS, ...SITE_FOOTER_ITEMS].find((item) => item.label.toLowerCase() === login) : undefined
  const named = (c: HubLiveChannel | RecapChannel, near?: true): SearchOption => isRecap(c)
    ? { kind: 'recap', key: `channel:${c.login}`, href: c.href, channel: c, near }
    : { kind: 'channel', key: `channel:${c.login}`, href: channelHref(c), channel: c, near }
  return [
    ...channels.map((c) => named(c)),
    ...recaps.map((c) => named(c)),
    ...(login && opensChannel(login, lookup?.state === 'recorded' ? lookup.stream.streamId : null) ? [{ kind: 'login', key: `channel:${login}`, href: loginHref(login, lookup), login, lookup } satisfies SearchOption] : []),
    ...(page ? [{ kind: 'page', key: `page:${page.to}`, href: page.to, label: page.label } satisfies SearchOption] : []),
    ...games.map((g): SearchOption => ({ kind: 'game', key: `game:${g.name}`, href: hubGameHref(g.name), game: g })),
    ...emotes.map((e): SearchOption => ({ kind: 'emote', key: `emote:${providerKey(e.provider)}:${e.name}`, href: hubEmoteHref(e.name), emote: e })),
    ...near.map((c) => named(c, true)),
  ]
}

const row = (option: SearchOption): SearchChoice => ({ state: 'row', key: option.key })

export function searchChoice({ value, options, picked, lookup, list }: {
  value: string
  options: readonly SearchOption[]
  /** The row the arrows or the pointer moved to. */
  picked: string | null
  lookup: ChannelLookup | null
  list: SearchListState
}): SearchChoice {
  const chosen = picked ? options.find((o) => o.key === picked) : undefined
  if (chosen) return row(chosen)
  const words = value.trim().toLowerCase()
  if (!words) return { state: 'none' }
  const name = typedLogin(value)
  const exact = options.find((o) => o.kind === 'channel' && o.channel.login === name)
  if (exact) return row(exact)
  const login = options.find((o) => o.kind === 'login')
  if (login && lookup?.state === 'recorded') return row(login)
  // The name of a game or an emote typed in full is an exact choice too, once nobody recorded goes by it.
  const known = options.filter((o) => (o.kind === 'channel' || o.kind === 'recap') && !o.near) as Extract<SearchOption, { kind: 'channel' | 'recap' }>[]
  const alike = known.find((o) => sameName(o.channel, name))
  const named = options.find((o) => (o.kind === 'game' && o.game.name.toLowerCase() === words) || (o.kind === 'emote' && o.emote.name.toLowerCase() === words))
  const start = looseName(name) || name
  const starts = alike ?? (start
    ? known.find((o) => looseName(o.channel.login).startsWith(start) || looseName(o.channel.displayName || '').startsWith(start))
    : undefined)
  if (login && isPlausibleTwitchLogin(name)) {
    // A live channel with a longer name never stands in for the typed one until its lookup says nobody recorded goes by it.
    if (list === 'loading') return { state: 'wait' }
    if (!lookup) return named || starts ? { state: 'wait' } : row(login)
    if (lookup.state === 'unrecorded') return row(named ?? starts ?? login)
    return row(login)
  }
  // A name a page of the site has: a recording of that channel, had there been one, was already taken above.
  const page = options.find((o) => o.kind === 'page')
  if (page) {
    if (!lookup && channelAddress(name) === 'stream') return { state: 'wait' }
    return row(page)
  }
  // Text no login can be ("h", "just chatting"): only a row on show, never the text itself.
  const shown = named ?? starts ?? options.find((o) => o.kind === 'game')
  // A channel with a recap may be live too: the list says so first.
  if (shown && !(shown.kind === 'recap' && list === 'loading')) return row(shown)
  if (list === 'loading') return { state: 'wait' }
  // Nothing by that name: an emote it is part of, the name run together, or the nearest name.
  const left = options.find((o) => o.kind === 'emote') ?? login ?? options[0]
  return left ? row(left) : { state: 'none' }
}

/**
 * The state of the live list behind a hub read (usePublicHubData). A saved copy is a list only if it kept
 * the channels: the front page saves its tickers alone, so on a return visit the live read still decides.
 */
export function searchListState(hub: {
  data: { liveChannels?: readonly unknown[] } | null
  loadSource: string | null
  loading: boolean
  hubReadPending: boolean
  hubReadLate: boolean
}): SearchListState {
  const listed = hub.loadSource !== 'stats-fallback' && (hub.loadSource !== 'cache' || Boolean(hub.data?.liveChannels?.length))
  if (hub.data && listed) return 'ready'
  return (hub.loading || hub.hubReadPending) && !hub.hubReadLate ? 'loading' : 'failed'
}
