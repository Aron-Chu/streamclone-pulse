/** The Hub's docked search for a page without a search of its own. Loaded by HeaderSearch on first use. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { usePublicHubData } from '../../../hooks/usePublicHubData'
import type { HubLiveChannel } from '../../../lib/publicHub'
import { HubV5DockSearch } from '../hub/v5/HubV5TopBar'
import { hubCategoryArt, hubSearchEmotes, hubSearchGames, whereChatIs } from '../hub/v5/hubV5Model'
import { searchListState } from '../hub/v5/hubSearchChoice'
import { createHubV5SearchStore, HubV5SearchContext } from '../hub/v5/hubV5SearchStore'
import type { HeaderSearchEarly } from './HeaderSearch'
import '../hub/d3/hub-d3-tokens.css' // the public pages have no Hub to bring these, and the list is see-through without them
import '../hub/v5/hub-v5.css'

const NO_LIVE: readonly HubLiveChannel[] = []

export function HeaderSearchField({ focusRequest, early }: { focusRequest: number; early: HeaderSearchEarly }) {
  const { pathname } = useLocation()
  const hub = usePublicHubData({ pollMs: 0, activityWindow: '30m', projection: 'tickers' })
  const { data } = hub
  const live = data?.liveChannels ?? NO_LIVE
  const games = useMemo(
    () => hubSearchGames(whereChatIs(live, undefined, '30m'), hubCategoryArt(data?.livePulseMoments ?? [])),
    [live, data?.livePulseMoments],
  )
  const emotes = useMemo(() => hubSearchEmotes([{ topEmotes: data?.topEmotes }]), [data?.topEmotes])
  const [store] = useState(() => {
    const made = createHubV5SearchStore()
    made.set({ docked: true, value: early.value }) // docked: nothing on the page to wait for
    return made
  })

  const handed = useRef(false)

  useEffect(() => {
    const { dock, openDock } = store.inputs
    const first = !handed.current
    handed.current = true
    // The reader went to another field while this one was loading: leave them there.
    if (first && document.activeElement && document.activeElement !== document.body) return
    if (dock && !dock.getClientRects().length) openDock?.() // the closed row of a narrow bar; it takes the cursor as it opens
    dock?.focus()
    if (first && early.value) {
      dock?.setSelectionRange(early.value.length, early.value.length)
      if (early.submitted) dock?.form?.requestSubmit()
    } else dock?.select()
  }, [focusRequest, store, early])

  // The picked page is open: the box is done, though the header can outlive the page.
  useEffect(() => () => {
    store.set({ value: '' })
    store.inputs.dock?.blur()
  }, [pathname, store])

  return (
    <HubV5SearchContext.Provider value={store}>
      <HubV5DockSearch live={live} games={games} emotes={emotes} list={searchListState(hub)} alone />
    </HubV5SearchContext.Provider>
  )
}
