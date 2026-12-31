import type { HubLivePulseMoment } from '../../../lib/publicHub'
import { momentComparisonBadge } from '../../../lib/momentComparison'
import type { HubFacePerson } from './HubStackLayers'

/** The streamers who can stand on the hub graph: one entry a moment, from every moment the page already holds. */
export function hubPeople(moments: readonly HubLivePulseMoment[], avatars?: ReadonlyMap<string, string> | null): HubFacePerson[] {
  const seen = new Set<string>()
  const out: HubFacePerson[] = []
  for (const moment of moments) {
    const { login, at, chatPerMin } = moment
    if (!login || !at || !(chatPerMin! > 0)) continue
    const key = `${login.toLowerCase()}|${at}`
    if (seen.has(key)) continue
    seen.add(key)
    const badge = momentComparisonBadge(moment.comparison, 'chat')
    const emote = moment.topEmotes?.[0]
    out.push({
      key,
      login: login.toLowerCase(),
      name: moment.displayName || login,
      src: moment.profileImageUrl ?? avatars?.get(login.toLowerCase()) ?? null,
      at,
      chatPerMin: chatPerMin!,
      usual: badge?.series === 'chat' && badge.lift != null ? `${badge.short} usual` : null,
      emote: emote?.imageUrl ? { name: emote.name, src: emote.imageUrl } : null,
    })
  }
  return out
}
