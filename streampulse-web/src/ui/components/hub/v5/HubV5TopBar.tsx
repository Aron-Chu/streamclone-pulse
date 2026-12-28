/**
 * The hub's two pieces of the analytics top bar (11-01 board). The docked search: once the hero's
 * search has scrolled under the bar, the bar shows its own box with the same typed text (from
 * 1100 px a field on the bar's middle between the links and the buttons, narrower a search button
 * that opens a full row under the bar). It stays while you type in it. The front page's header
 * docks the same box (Landing). The install button: hidden while the hero's install card is on
 * screen, so the page shows one at a time.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { HubLiveChannel } from '../../../../lib/publicHub'
import { InstallCta } from '../../InstallCta'
import { SiteHeaderStepBack, useBarCentre } from '../../SiteHeader'
import { HubV5Icon } from './HubV5Icon'
import { HubV5SearchBox } from './HubV5SearchBox'
import type { SearchListState } from './hubSearchChoice'
import type { HubSearchEmote, HubSearchGame } from './hubV5Model'
import { useHubV5Search, useHubV5SearchStore } from './hubV5SearchStore'

const LEAVE_MS = 200

export function HubV5DockSearch({ live, games, emotes, list, alone = false }: {
  live: readonly HubLiveChannel[]
  games?: readonly HubSearchGame[]
  emotes?: readonly HubSearchEmote[]
  list?: SearchListState
  /** The page has no search of its own, so a phone's button opens this field instead of going to the page's. */
  alone?: boolean
}) {
  const store = useHubV5SearchStore()
  const docked = useHubV5Search((s) => s.docked)
  const [open, setOpen] = useState(false)
  const [focused, setFocused] = useState(false)
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 719px)').matches)
  const fieldRef = useRef<HTMLDivElement>(null)
  const blurTimer = useRef<number | undefined>(undefined)
  const shown = docked || focused
  useBarCentre(fieldRef)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined
    const media = window.matchMedia('(max-width: 719px)')
    const update = () => setPhone(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const openSearch = useCallback(() => {
    if (phone && store.inputs.hero) {
      // A phone goes back to the page's own, larger field.
      store.inputs.hero.focus({ preventScroll: true })
      store.inputs.hero.scrollIntoView({ block: 'center', behavior: 'instant' })
    } else if (!open) setOpen(true)
    else store.inputs.dock?.focus()
  }, [phone, store, open])

  useEffect(() => {
    store.inputs.openDock = openSearch
    return () => {
      store.inputs.openDock = null
      window.clearTimeout(blurTimer.current)
    }
  }, [store, openSearch])

  // Scrolled back up: the narrow row closes, unless you're typing in it.
  useEffect(() => {
    if (!docked && !focused) setOpen(false)
  }, [docked, focused])

  useEffect(() => {
    if (fieldRef.current) fieldRef.current.inert = !shown
  }, [shown])

  // The narrow row takes focus as it opens.
  useEffect(() => {
    if (open) store.inputs.dock?.focus()
  }, [open, store])

  return (
    <>
      <button
        type="button"
        className="hv5-dock-btn"
        aria-label="Search streamers or games"
        aria-expanded={phone && !alone ? undefined : open}
        hidden={!docked && !phone}
        data-docked={docked ? '' : undefined}
        onClick={openSearch}
      >
        <HubV5Icon name="search" />
      </button>
      <div
        ref={fieldRef}
        className="hv5-dock hv5-layer hub-d3-layer"
        data-shown={shown ? '' : undefined}
        data-open={open ? '' : undefined}
        onFocus={() => {
          window.clearTimeout(blurTimer.current)
          setFocused(true)
        }}
        onBlur={() => {
          // After the list's own close, so a tap on a row still lands.
          window.clearTimeout(blurTimer.current)
          blurTimer.current = window.setTimeout(() => {
            if (fieldRef.current?.contains(document.activeElement)) return
            setFocused(false)
            setOpen(false)
          }, LEAVE_MS)
        }}
      >
        <HubV5SearchBox live={live} variant="dock" games={games} emotes={emotes} list={list} />
      </div>
    </>
  )
}

export function HubV5BarInstall() {
  const promoVisible = useHubV5Search((s) => s.promoVisible)
  return (
    <SiteHeaderStepBack hidden={promoVisible}>
      <InstallCta className="site-header__install" label="short" icon="mark" data-cta="chrome-install-analytics" />
    </SiteHeaderStepBack>
  )
}
