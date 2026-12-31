import { providerKey } from '../../../../lib/hubProviderKey'
/**
 * The hub's search (R5-12 / R5-14, mockup hub.js masthead), in the hero
 * ("hero": 60 px field with a Search button) or docked in the top bar once the
 * hero's has scrolled under it ("dock": compact, Enter to go). Both boxes share
 * the typed text through the hub search store; each keeps its own list. Focus
 * lists the busiest live channels; typing filters them and highlights the row
 * Enter opens (hubSearchChoice.ts); while an answer that could change it is on
 * its way, Enter waits for that answer.
 *
 * One box that knows more (3A, 11-02): a login no live row matches gets, after
 * a pause in typing, a real row from StreamPulse's records ("xQc · Offline ·
 * last streamed Oct 31 · GTA V", or "Can't check right now" when the read
 * fails); "Games live now" lists the games live channels are counted in, and a
 * pick sets the hub's game filter; "Emotes" lists the hub's counted emotes,
 * and a pick finds the emote on the Top emotes map. Off the hub both picks
 * open the hub with ?game= or ?emote=.
 */
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import type { HubLiveChannel } from '../../../../lib/publicHub'
import { channelAddress } from '../../../../lib/channelRoute'
import { looseName, nearestChannels, RECAP_CHANNELS } from '../../../../lib/channelNames'
import { ENGLISH_CHROME, useSiteChrome } from '../../../../lib/siteChrome'
import { giveBack, takeEarlySearch } from '../../../../lib/earlySearch'
import { lookupChannel, lookupLine, readChannelLookup, type ChannelLookup } from '../../../../lib/channelLookup'
import { sanitizeEmoteImageUrl } from '../../../../lib/emoteAssetUrl'
import { HubV5Avatar } from './HubV5Avatar'
import { HubV5Icon } from './HubV5Icon'
import {
  boxArtAt,
  gameInitials,
  channelsByViewers,
  formatHubInt,
  searchChannels,
  searchEmotes,
  searchGames,
  typedLogin,
  type HubSearchEmote,
  type HubSearchGame,
} from './hubV5Model'
import { useHubV5Search, useHubV5SearchStore } from './hubV5SearchStore'
import { searchChoice, searchOptions, type SearchListState, type SearchOption } from './hubSearchChoice'

export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent)
/** Q1 (11-02): the field says what it finds; its name keeps the verb. */
export const HUB_SEARCH_PLACEHOLDER = ENGLISH_CHROME.search.words
/** The field's name for screen readers: the placeholder's words, said as an action. */
export const HUB_SEARCH_LABEL = ENGLISH_CHROME.search.label
const BLUR_CLOSE_MS = 150
/** K1 (11-02): the window this much taller than the visual viewport means a phone keyboard is up. */
const KEYBOARD_MIN_PX = 100
/** The pause in typing before the box asks about a login: one read per settled name, not one per key. */
export const LOOKUP_DELAY_MS = 300
const NO_GAMES: readonly HubSearchGame[] = []
const NO_EMOTES: readonly HubSearchEmote[] = []
const PROVIDERS: Record<string, string> = { twitch: 'Twitch', seventv: '7TV', '7tv': '7TV', bttv: 'BTTV', ffz: 'FFZ' }

const HEADINGS: Record<SearchOption['kind'], string> = { channel: 'Live now', recap: 'Recaps', login: 'Channels', page: 'Pages', game: 'Games live now', emote: 'Emotes' }

/** useLayoutEffect, without its warning where the page is prerendered. */
const usePaintEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** A row's element id from its key: the same row keeps its id when the list reorders. */
const keyId = (key: string) => key.replace(/[^a-z0-9_-]/gi, (c) => `.${c.charCodeAt(0).toString(16)}`)

export function HubV5SearchBox({
  live,
  variant,
  games = NO_GAMES,
  emotes = NO_EMOTES,
  platform,
  list = 'ready',
}: {
  live: readonly HubLiveChannel[]
  variant: 'hero' | 'dock'
  /** The games live channels are counted in (hubSearchGames). */
  games?: readonly HubSearchGame[]
  /** The hub's counted emotes (hubSearchEmotes). */
  emotes?: readonly HubSearchEmote[]
  /** The one platform the search covers, named in the field while the page shows others too (F4, 12-12). */
  platform?: string
  /** Whether the live channels are in: an empty list still loading is not "nothing matches". */
  list?: SearchListState
}) {
  const navigate = useNavigate()
  const { search: words } = useSiteChrome()
  const store = useHubV5SearchStore()
  const value = useHubV5Search((s) => s.value)
  const uid = useId()
  const inputId = `${uid}q`
  const listId = `${uid}sugg`
  const optionId = (key: string) => `${uid}sg-${keyId(key)}`
  const inputRef = useRef<HTMLInputElement | null>(null)
  const blurTimer = useRef<number | undefined>(undefined)
  /** An Enter is waiting for the answer that decides what it opens; typing on, closing or leaving drops it. */
  const [waiting, setWaiting] = useState(false)
  /** The one move that Enter may make: a repeated render or a second answer finds it spent. */
  const turn = useRef(false)
  /** The last move was by key, so its row may need scrolling to. */
  const byKey = useRef(false)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  /** The row the arrows or the pointer moved to; without one the highlight is Enter's own choice. */
  const [picked, setPicked] = useState<string | null>(null)
  const [found, setFound] = useState<ChannelLookup | null>(null)

  const byViewers = useMemo(() => channelsByViewers(live), [live])
  const gameHits = useMemo(() => searchGames(games, value), [games, value])
  const emoteHits = useMemo(() => searchEmotes(emotes, value, 2), [emotes, value])
  // with games or emotes to show, four live rows, so the list stays about as tall as six
  const result = useMemo(() => searchChannels(byViewers, value, gameHits.length || emoteHits.length ? 4 : 6), [byViewers, value, gameHits.length, emoteHits.length])

  // The channels with a recap that the text is part of and the live rows don't already name.
  const recapHits = useMemo(() => {
    const key = looseName(typedLogin(value))
    if (key.length < 2) return []
    return RECAP_CHANNELS.filter((c) => c.login !== result.openLogin && !result.channels.some((live) => live.login === c.login)
      && [c.login, c.displayName].some((name) => looseName(name).includes(key))).slice(0, 3)
  }, [value, result])
  const hits = result.channels.length + recapHits.length + gameHits.length + emoteHits.length

  // A login no live row matches: once typing pauses, StreamPulse's records for it (kept answers show at once).
  const login = result.openLogin ?? (hits ? null : result.joinedLogin)
  useEffect(() => {
    if (!login || !(open || waiting)) return undefined
    const kept = readChannelLookup(login)
    if (kept) {
      setFound(kept)
      return undefined
    }
    let current = true
    const timer = window.setTimeout(() => {
      void lookupChannel(login).then((answer) => { if (current) setFound(answer) })
    }, waiting ? 0 : LOOKUP_DELAY_MS)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [login, open, waiting])
  const lookup = found && found.login === login ? found : null

  // A typo: once the records hold no such login, the nearest names we know.
  const near = useMemo(
    () => (hits || !value.trim() || (login && (!lookup || lookup.state === 'recorded')) ? [] : nearestChannels([...byViewers, ...RECAP_CHANNELS], typedLogin(value))),
    [hits, value, login, lookup, byViewers],
  )

  const options = useMemo(
    () => searchOptions({ channels: result.channels, recaps: recapHits, login, lookup, games: gameHits, emotes: emoteHits, near }),
    [result, recapHits, login, lookup, gameHits, emoteHits, near],
  )
  const typed = value.trim()
  const choice = useMemo(() => searchChoice({ value, options, picked, lookup, list }), [value, options, picked, lookup, list])
  const active = choice.state === 'row' ? options.findIndex((o) => o.key === choice.key) : -1
  // One short line under the rows: what is still loading, what failed, or that nothing matched.
  const note = !typed ? null
    : waiting ? `Finding “${typed}”…`
    : list === 'loading' && !options.some((o) => o.kind === 'channel') ? 'Loading live channels…'
    : options.length ? null
    : login && channelAddress(login) !== 'channel' ? `“${typed}” is also a page name here, so it can’t open as a channel.`
    : list === 'failed' ? 'Live channels aren’t loading right now. Type a full name to look it up.'
    : `No channel, game or emote matches “${typed}”. Try the name in their Twitch link.`
  const expanded = open && (options.length > 0 || note !== null)

  const close = useCallback(() => {
    setOpen(false)
    setPicked(null)
  }, [])

  useEffect(() => () => window.clearTimeout(blurTimer.current), [])
  // K1 (11-02): with a phone keyboard up, rows under it could not be reached. While the list is open it ends 8 px
  // above the keyboard (no shorter than 120 px) and scrolls inside; the page stays put. Keyboard closed, nothing changes.
  // The visible bottom is the lower of the two readings: Chrome measures the list from the layout viewport, so the
  // visual viewport's offset counts, but iPhone Safari measured it from the visual viewport itself, and adding the
  // offset there left the front page's list 170 px under the keyboard (real phones, 11-03).
  useEffect(() => {
    const list = listRef.current
    const vv = typeof window === 'undefined' ? null : window.visualViewport
    if (!expanded || !list || !vv) return undefined
    const fit = () => {
      if (window.innerHeight - vv.height * vv.scale < KEYBOARD_MIN_PX) {
        list.style.removeProperty('--hv5-sugg-room')
        return
      }
      const bottom = Math.min(vv.height, vv.offsetTop + vv.height)
      const room = Math.max(120, Math.floor(bottom - list.getBoundingClientRect().top - 8))
      list.style.setProperty('--hv5-sugg-room', `${room}px`)
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    // the room stays set while the closing list fades, so it doesn't grow on its way out
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
    }
  }, [expanded])
  // the list scrolls inside when long: the arrow keys keep their row in sight
  useEffect(() => {
    if (!picked || !byKey.current) return
    byKey.current = false
    document.getElementById(`${uid}sg-${keyId(picked)}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [picked, uid])
  useEffect(() => {
    const inputs = store.inputs
    inputs[variant] = inputRef.current
    return () => {
      if (inputs[variant] === inputRef.current) inputs[variant] = null
    }
  }, [store, variant])

  /** On the hub a game or an emote acts in place (the game filter, the map); the text clears so the list goes. */
  const actOn = (option: SearchOption): boolean => {
    const act = option.kind === 'game' ? store.actions.game : option.kind === 'emote' ? store.actions.emote : null
    if (!act) return false
    close()
    store.set({ value: '' })
    inputRef.current?.blur()
    act(option.kind === 'game' ? option.game.name : option.kind === 'emote' ? option.emote.name : '')
    return true
  }

  const cancel = useCallback(() => {
    turn.current = false
    setWaiting(false)
  }, [])
  /** Opens a row, once: the wait it may have come from is over first. */
  const activate = (option: SearchOption) => {
    cancel()
    if (actOn(option)) return
    close()
    navigate(option.href)
  }

  /** Enter: the highlighted row. With none yet because an answer is still on its way, that answer decides. */
  const go = (): boolean => {
    if (choice.state === 'row') {
      const option = options.find((o) => o.key === choice.key)
      if (option) activate(option)
      return true
    }
    setOpen(true)
    if (choice.state === 'none') {
      inputRef.current?.select() // nothing to open: the next key starts the name over
      return false
    }
    turn.current = true
    setWaiting(true)
    return true
  }

  // An Enter that had to wait goes when its answer is in, unless the reader typed on, closed the box or left it.
  useEffect(() => {
    if (!waiting || !turn.current || choice.state === 'wait') return
    if (choice.state === 'row') {
      const option = options.find((o) => o.key === choice.key)
      if (option) activate(option)
    } else cancel()
  })
  const { pathname } = useLocation()
  const shownPath = useRef(pathname)
  useEffect(() => {
    if (shownPath.current === pathname) return
    shownPath.current = pathname
    cancel()
  }, [pathname, cancel])

  // The box that replaces the prerendered one takes over what was typed there: the words, the cursor and an Enter.
  usePaintEffect(() => {
    const input = inputRef.current
    const early = variant === 'hero' && input ? takeEarlySearch() : null
    if (!early || !input) return
    // Focus returns only if the reader left it here and has put it nowhere else since.
    giveBack(input, early)
    store.set({ value: early.value })
    if (early.submitted) {
      turn.current = true
      setOpen(true)
      setWaiting(true)
    }
  }, [store, variant])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter and the arrows belong to the input method while it is putting a word together.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      cancel()
      if (!open) setOpen(true)
      if (!options.length) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      const from = open ? active : -1
      byKey.current = true
      setPicked(options[from < 0 && step < 0 ? options.length - 1 : (from + step + options.length) % options.length]!.key)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      go()
      return
    }
    if (event.key === 'Escape') {
      cancel()
      if (expanded) {
        event.preventDefault()
        close()
      } else if (value) {
        store.set({ value: '' })
      } else {
        // On a narrow page the field closes, so focus goes back to the button that opened it. Elsewhere it stays put.
        const opener = inputRef.current?.closest('.hv5-dock')?.parentElement?.querySelector<HTMLElement>('.hv5-dock-btn')
        if (opener && !opener.hidden && opener.offsetParent) opener.focus()
      }
    }
  }

  const onPick = (option: SearchOption) => (event: ReactMouseEvent<HTMLAnchorElement>) => {
    cancel()
    if (actOn(option)) {
      event.preventDefault()
      return
    }
    close()
  }

  return (
    // A real form, so the prerendered box searches (on the Hub) before any script has run.
    <form
      className={variant === 'hero' ? 'hv5-search' : 'hv5-search hv5-search--dock'}
      role="search"
      action="/analytics"
      method="get"
      data-search={variant}
      onSubmit={(event) => {
        event.preventDefault()
        if (!go()) inputRef.current?.focus()
      }}
      onBlur={(event) => {
        // Leaving the box drops an Enter still waiting; a hidden window (another tab) does not count as leaving.
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        if (document.activeElement !== event.target) cancel()
      }}
    >
      <label className="hv5-field" htmlFor={inputId}>
        <HubV5Icon name="search" />
        <input
          ref={inputRef}
          id={inputId}
          name="q"
          type="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? optionId(options[active]!.key) : undefined}
          aria-label={platform ? `Search ${platform} names or games` : words.label}
          placeholder={platform ? `${platform} names or games` : words.words}
          spellCheck={false}
          autoComplete="off"
          value={value}
          onChange={(event) => {
            cancel()
            store.set({ value: event.target.value })
            setOpen(true)
            setPicked(null)
          }}
          onFocus={() => {
            window.clearTimeout(blurTimer.current)
            setOpen(true)
            setPicked(null)
          }}
          onBlur={() => {
            window.clearTimeout(blurTimer.current)
            blurTimer.current = window.setTimeout(close, BLUR_CLOSE_MS)
          }}
          onKeyDown={onKeyDown}
        />
        <span className="hv5-kbd" aria-hidden="true">{IS_MAC ? '⌘K' : 'Ctrl K'}</span>
        {variant === 'hero' ? (
          <button className="hv5-hero-go" type="submit">Search</button>
        ) : null}
      </label>
      <div
        ref={listRef}
        className="hv5-sugg"
        id={listId}
        role="listbox"
        aria-label="Search suggestions"
        hidden={!expanded}
        // The press keeps the cursor in the field, so a slow click still finds the list open.
        onMouseDown={(event) => event.preventDefault()}
      >
        {options.map((option, i) => {
          // a heading over each group: live channels (or the busiest, before typing), the looked-up login, games, emotes
          const prev = options[i - 1]
          const near = 'near' in option && option.near
          const group = near ? (prev && 'near' in prev && prev.near ? null : 'Did you mean') : option.kind === 'login' && prev?.kind === 'channel' ? null : option.kind !== prev?.kind ? (option.kind === 'channel' && !typed ? 'Busiest live channels' : HEADINGS[option.kind]) : null
          return (
            <Fragment key={option.key}>
              {group ? <div className="hv5-sg-h" aria-hidden="true">{group}</div> : null}
              <Link
                id={optionId(option.key)}
                role="option"
                aria-selected={i === active}
                // under live rows the login's row sits below a rule, as "Open analytics for" always has
                className={option.kind === 'login' && prev?.kind === 'channel' ? 'hv5-sg-open' : undefined}
                data-kind={option.kind}
                data-state={option.kind === 'login' ? option.lookup?.state ?? 'pending' : undefined}
                to={option.href}
                tabIndex={-1}
                onClick={onPick(option)}
                onPointerMove={(event: ReactPointerEvent) => {
                  // One highlight: moving the pointer onto a row makes it the one Enter opens.
                  if (event.pointerType !== 'mouse' || i === active || (!event.movementX && !event.movementY)) return
                  cancel()
                  setPicked(option.key)
                }}
              >
                <OptionBody option={option} />
                {i === active ? <kbd className="hv5-sg-go" aria-hidden="true">Enter</kbd> : null}
              </Link>
            </Fragment>
          )
        })}
        {note ? <div className="hv5-sg-none" aria-hidden="true">{note}</div> : null}
      </div>
      <span className="hv5-sg-status" role="status">{expanded ? note : null}</span>
    </form>
  )
}

/** "@harbor_light" beside a display name that is not the same word in other capitals. */
const handle = (login: string, name: string | undefined) => (name && name.toLowerCase() !== login ? `@${login}` : null)

function OptionBody({ option }: { option: SearchOption }) {
  if (option.kind === 'channel') {
    const c = option.channel
    return (
      <>
        <HubV5Avatar login={c.login} name={c.displayName} src={c.profileImageUrl} size={32} />
        <span className="hv5-sg-tx">
          <span className="hv5-sg-nm">{c.displayName || c.login}</span>
          <span className="hv5-sg-c">{[handle(c.login, c.displayName), c.category || 'No category'].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="hv5-sg-v">{c.viewers != null ? `${formatHubInt(c.viewers)} viewers` : ''}</span>
      </>
    )
  }
  if (option.kind === 'recap') {
    const { login, displayName } = option.channel
    return (
      <>
        <HubV5Avatar login={login} name={displayName} size={32} />
        <span className="hv5-sg-tx">
          <span className="hv5-sg-nm">{displayName}</span>
          <span className="hv5-sg-c">{[handle(login, displayName), 'Stream recap'].filter(Boolean).join(' · ')}</span>
        </span>
      </>
    )
  }
  if (option.kind === 'login') {
    const { login, lookup } = option
    // what StreamPulse holds for the login; until the read answers (or when it fails) the plain "Open analytics for"
    if (lookup && lookup.state !== 'unknown') {
      return (
        <>
          <HubV5Avatar login={login} name={lookup.profile?.displayName} src={lookup.profile?.avatar} size={32} />
          <span className="hv5-sg-tx">
            <span className="hv5-sg-nm">{lookup.profile?.displayName || login}</span>
            <span className="hv5-sg-c">{[handle(login, lookup.profile?.displayName), lookupLine(lookup)].filter(Boolean).join(' · ')}</span>
          </span>
        </>
      )
    }
    return (
      <>
        <HubV5Icon name="search" />
        <span>Open analytics for <b>{login}</b></span>
        <span className="hv5-sg-k">{lookup ? lookupLine(lookup) : 'Checking…'}</span>
      </>
    )
  }
  if (option.kind === 'page') {
    return (
      <>
        <HubV5Icon name="search" />
        <span>Open the <b>{option.label}</b> page</span>
      </>
    )
  }
  if (option.kind === 'game') {
    const g = option.game
    return (
      <>
        <span className="hv5-sg-gm" aria-hidden="true"><SearchGameArt url={g.art} name={g.name} /></span>
        <span className="hv5-sg-tx">
          <span className="hv5-sg-nm">{g.name}</span>
          <span className="hv5-sg-c">{g.n === 1 ? '1 channel live' : `${formatHubInt(g.n)} channels live`}</span>
        </span>
        <span className="hv5-sg-v">Show channels</span>
      </>
    )
  }
  const e = option.emote
  const src = sanitizeEmoteImageUrl(e.imageUrl)
  return (
    <>
      <span className="hv5-sg-em" aria-hidden="true">{src ? <img src={src} alt="" width={28} height={28} decoding="async" referrerPolicy="no-referrer" /> : null}</span>
      <span className="hv5-sg-tx">
        <span className="hv5-sg-nm">{e.name}</span>
        <span className="hv5-sg-c">{PROVIDERS[providerKey(e.provider)] || 'Emote'}</span>
      </span>
      <span className="hv5-sg-v">Find on the map</span>
    </>
  )
}

/**
 * A game's cover in a suggestion: the vetted art when the hub sent one, else its initials. Not the rack's GameArt,
 * which falls back to Twitch art by name from the analytics package: the front page shares this box, and public
 * pages stay free of analytics UI.
 */
function SearchGameArt({ url, name }: { url: string | undefined; name: string }) {
  const src = url ? boxArtAt(url, 72, 96) : null
  const [failed, setFailed] = useState<string | null>(null)
  if (!src || failed === src) return <span>{gameInitials(name)}</span>
  return <img src={src} alt="" width={24} height={32} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
}
