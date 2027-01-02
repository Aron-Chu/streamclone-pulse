/** An emote's own page and the list of emotes. Each answers its question first; how we counted waits under a fold. */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { EMOTES_PATH, emotesPageEnabled } from '../../lib/emotesPageFlag'
import { hashTargetId } from '../../lib/routeScroll'
import { alsoTyped, count, day, list, Measure, minuteAt, Name, NoPageYet, paceWords, PeakWords, perK, Picture, possessive, rateWords, SERVICE, short, TypedToo, type EmotePayload, type EmoteRow, type EmotesPayload } from './dataPageParts'
import { Bars, Crumbs, ExtensionBar, FindBox, Share, type Bar } from './wideParts'

type Parts = { /** The label of an unapproved draft. */ draft: ReactNode; /** How the numbers were counted. */ method: ReactNode }
const byUses = (rows: EmotePayload['rows']) => [...rows].sort((a, b) => b.uses - a.uses)

/** Answers our own numbers give, so every emote has them. */
function countedAnswers(page: EmotePayload): { q: string; a: string }[] {
  const [most, second] = byUses(page.rows)
  const addOns = page.services.filter((service) => service.provider !== 'twitch').map((service) => SERVICE[service.provider]!)
  return [
    { q: 'Who uses it most?', a: page.uses === null
      ? `Of the chats we could count, ${most.name}’s sent the most: ${count(most.uses)}.`
      : `${most.name}’s chat sent ${count(most.uses)} of the ${count(page.uses)} we counted. ${second.name}’s was next with ${count(second.uses)}.` },
    page.services.some((service) => service.provider === 'twitch')
      ? { q: `Do I need an add-on to see ${page.code}?`, a: `No. ${page.code} is one of Twitch’s own emotes, so everybody sees the picture.` }
      : { q: 'Why do I see the word and no picture?', a: `${page.code} isn’t one of Twitch’s own emotes. You need an add-on such as ${addOns.join(' or ')}, in a channel that has it.` },
  ]
}

function DayChart({ page, days }: { page: EmotePayload; days: number[] }) {
  const dayAt = (index: number) => day(new Date(Date.parse(`${page.window.from}T00:00:00Z`) + index * 86_400_000).toISOString())
  const most = Math.max(...days)
  return <Bars className="wp-days" bars={days.map((value, index): Bar => ({ value, when: dayAt(index) }))} label={`${page.code}, uses each day`}
    say={(bar) => [count(bar.value ?? 0), `on ${bar.when}`]} idle={<>Most in one day: <b>{count(most)}</b> on {dayAt(days.indexOf(most))}</>}
    axis={[dayAt(0), dayAt(Math.floor(days.length / 2)), dayAt(days.length - 1)]} />
}

export function EmotePage({ page, draft, method }: Parts & { page: EmotePayload }) {
  const { code, words, window: span } = page
  const ranked = byUses(page.rows)
  const uncounted = page.unsettled ?? []
  const fastest = page.rows[0]
  const needsSource = words && !words.sourceUrl && <span className="wp-draft">needs a source</span>
  // A written answer takes the place of the counted one to the same question.
  const written = words?.qa ?? []
  const asked = [...written, ...countedAnswers(page).filter(({ q }) => !written.some((item) => item.q.toLowerCase() === q.toLowerCase()))]
  const source = words?.sourceUrl && <a href={words.sourceUrl} rel="noopener noreferrer">Source</a>
  return <article className="wp">
    <Crumbs links={[['/', 'Home'], ['/emotes', 'Twitch emotes']]} here={code} />
    {draft}
    <header className="wp-box wp-answer">
      <div className="wp-pic"><Picture url={page.services[0]!.imageUrl} code={code} size={112} eager label fit /></div>
      <div><h1>{page.heading}</h1>
        {words ? <><p className="wp-say">{words.say} {!words.from && (needsSource || source)}</p>{words.from && <p className="wp-from">{words.from} {needsSource || source}</p>}</>
          : <p className="wp-say">{page.uses === null ? <>{fastest.name}’s chat used it at the highest rate we could count, {rateWords(fastest)}.</> : <>We counted it {count(page.uses)} times in {page.allChats} big Twitch chats.</>}</p>}
        {words && words.like.length > 0 && <p className="wp-chips"><span>Like it:</span>{words.like.map((other) => <a key={other.code} href={other.path}><Picture url={other.imageUrl} code={other.code} size={26} />{other.code}</a>)}</p>}
      </div>
    </header>

    <div className="wp-grid wp-grid--two">
      <section className="wp-box"><div className="wp-head"><h2>How much chat uses it</h2><span>{page.period}</span></div>
        {page.uses === null || !page.days
          ? <><p className="wp-big">{perK(fastest.perThousand)}</p><p className="wp-note">in every 1,000 messages in {fastest.name}’s chat, the highest rate we could count.</p>
            <ol className="wp-rows wp-who" aria-label="Uses in every 1,000 messages">{page.rows.slice(0, 4).map((row) => <li key={row.login}><b><Name chat={row} /></b><span className="wp-n">{perK(row.perThousand)} in 1,000</span><Share of={row.perThousand / fastest.perThousand} /></li>)}</ol>
            <p className="wp-note wp-why">{list(uncounted.map((chat) => chat.name))} {uncounted.length > 1 ? 'aren’t' : 'isn’t'} counted here, and {code} has no total, because some of those counts may be doubled.</p></>
          : <><p className="wp-big">{count(page.uses)}</p><DayChart page={page} days={page.days} /></>}
      </section>
      <section className="wp-box"><h2>Whose chat sends it most</h2>
        <ol className="wp-rows wp-who">{ranked.slice(0, 5).map((row) => <li key={row.login}><b><Name chat={row} /></b><span className="wp-n">{count(row.uses)} uses</span><Share of={row.uses / ranked[0]!.uses} /></li>)}</ol>
        <p className="wp-small">Seen in {page.allChats + uncounted.length} of the {span.chats} chats.</p>
      </section>
    </div>
    <div className="wp-grid wp-grid--flip">
      <section className="wp-box"><h2>Its biggest minute</h2><p className="wp-big">{count(page.peak.uses)}</p>
        <p className="wp-note">uses in {count(page.peak.messages)} messages in {page.peak.name}’s chat. One message can hold several.<br /><time dateTime={page.peak.at}>{minuteAt(page.peak.at)}</time></p>
        {page.peak.path && <a className="wp-more" href={page.peak.path}>See {page.peak.name}’s streams</a>}
      </section>
      <section className="wp-box"><h2>Questions people ask</h2><div className="wp-qa">{asked.map(({ q, a }) => <div key={q}><h3>{q}</h3><p>{a}</p></div>)}</div></section>
    </div>
    <ExtensionBar title="See what chat is spamming while you watch" cta="emote-page-install">StreamPulse is a free browser extension. It counts the emotes in chat, {code} included, and shows them beside Twitch chat.</ExtensionBar>

    <details className="wp-box wp-fold"><summary><h2>Every chat, and how we counted</h2></summary><div className="public-document data-page">
      <EveryChat page={page} />
      {method}
    </div></details>
    <p className="wp-foot">We count emotes in {span.chats} big Twitch chats, in {count(span.streams)} streams from {page.period}. Each saved minute keeps only its most used emotes, so the real numbers are higher.</p>
  </article>
}

/** The whole count behind the page: every chat with 50 uses or more, by rate. */
function EveryChat({ page }: { page: EmotePayload }) {
  const top = page.rows[0]
  const most = byUses(page.rows)[0]!
  const services = page.services.map((service) => `${SERVICE[service.provider]}${page.services.length > 1 && service.uses != null ? ` (${count(service.uses)})` : ''}`)
  return <>
    {page.uses == null
      ? <p className="data-answer"><strong>We can’t give a total for {page.code}.</strong> In some saved minutes from {possessive(page.unsettled!)}, {page.code} has the same count twice, and we can’t tell if that is one emote or two. Of the chats we could count, {top.name}’s used it at the highest rate, {rateWords(top)}.</p>
      : <p className="data-answer"><strong>{top.name}’s chat used {page.code} at the highest rate</strong>, {rateWords(top)}. {page.allChats > page.chats ? `We counted ${count(page.uses)} uses in ${page.allChats} chats. The ${page.chats} with at least 50 are below.` : `We counted ${count(page.uses)} uses across the ${page.chats} of ${page.window.chats} chats that used it at least 50 times.`}{most.uses > page.uses / 2 && ` ${most.name}’s chat alone sent ${Math.round(most.uses / page.uses * 100)}% of all of them.`}</p>}
    <TypedToo code={page.code} />
    <p className="data-proof">Counted under {list(services)}.</p>

    <section aria-labelledby="data-who"><h2 id="data-who">{page.code} by chat</h2>
      <div className="recap-table-wrap"><table className="recap-table data-table"><thead><tr><th scope="col">Streamer</th><th scope="col">Uses per 1,000 messages</th><th scope="col" className="is-number">Uses counted</th></tr></thead>
        <tbody>{page.rows.map((row) => <tr key={row.login}><th scope="row" data-label="Streamer"><Name chat={row} /></th>
          <td data-label="Uses per 1,000 messages" data-unit="per 1,000" className="is-main is-measure"><Measure share={row.perThousand / top.perThousand}>{perK(row.perThousand)}</Measure></td>
          <td data-label="Uses counted" className="is-number">{count(row.uses)}</td></tr>)}</tbody></table></div>
      <NoPageYet rows={page.rows} />
    </section>

    <section aria-labelledby="data-when"><h2 id="data-when">When chat sent it</h2>
      <p>{paceWords(page.code, page.pace)}{page.pace >= 1.05 && ' Busy minutes are also likelier to include any emote.'} <PeakWords peak={page.peak} /></p>
    </section>

    {page.with.length > 0 && <section aria-labelledby="data-with"><h2 id="data-with">Emotes used in the same minutes</h2>
      <p>The share of {page.code}’s minutes that had each one too. It doesn’t mean they were in the same message.</p>
      <ul className="data-chips">{page.with.map((other) => <li key={other.code}>{other.imageUrl && <Picture url={other.imageUrl} code={other.code} size={24} />}{other.path ? <a href={other.path}>{other.code}</a> : <span>{other.code}</span>} <span className="data-chips__share">{other.share}%</span></li>)}</ul>
    </section>}
  </>
}

function EmoteDetail({ row }: { row: EmoteRow }) {
  const { slug, rows, pace, peak, with: others } = row.detail!
  const best = rows[0].perThousand
  return <details className="data-detail" id={`emote-${slug}`}>
    <summary><h3>{row.code}</h3></summary>
    <div className="data-detail__body">
      <div className="recap-table-wrap"><table className="recap-table data-table"><caption className="usual-sr">{row.code} by chat, highest rate first</caption><thead><tr><th scope="col">Streamer</th><th scope="col">Uses per 1,000 messages</th><th scope="col" className="is-number">Uses counted</th></tr></thead>
        <tbody>{rows.map((use) => <tr key={use.login}><th scope="row" data-label="Streamer"><Name chat={use} /></th>
          <td data-label="Uses per 1,000 messages" data-unit="per 1,000" className="is-main is-measure"><Measure share={use.perThousand / best}>{perK(use.perThousand)}</Measure></td>
          <td data-label="Uses counted" className="is-number">{count(use.uses)}</td></tr>)}</tbody></table></div>
      <p>{paceWords(row.code, pace)} <PeakWords peak={peak} /></p>
      {row.topCount.login !== row.top.login && <p>{row.topCount.name}’s chat sent it the most times, {count(row.topCount.uses)}.</p>}
      {others.length > 0 && <p>Often in the same minutes: {list(others.map((other) => `${other.code} (${other.share}%)`))}.</p>}
      <p>{row.allChats > row.chats ? `We counted ${count(row.uses)} uses in ${row.allChats} chats, ${row.chats} of them with at least 50.` : `${row.chats} chats used it at least 50 times.`}{row.path && <> <a href={row.path}>Daily totals and chats with 50+ uses for {row.code}</a></>}</p>
    </div>
  </details>
}

/** Opens what the address names, and every fold around it. Following a link there moves the keyboard too. */
function openFromHash(event?: { type: string }) {
  const id = hashTargetId(location.hash)
  const target = id ? document.getElementById(id) : null
  if (!target?.closest('.wp')) return
  let opened = false
  for (let fold = target.closest('details'); fold; fold = fold.parentElement?.closest('details') ?? null) if (!fold.open) { fold.open = true; opened = true }
  if (opened) target.scrollIntoView({ block: 'start' })
  if (!event) return
  const control = target instanceof HTMLDetailsElement ? target.querySelector('summary') : target
  if (control === target) target.tabIndex = -1
  control?.focus({ preventScroll: true })
}
/** A link to one emote opens its section, on arrival and later. Without a script the link still lands on its fold, closed. */
function useOpenFromHash() {
  useEffect(() => {
    const open = openFromHash
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [])
}
/** The address can already name this link's target, and then nothing changes to open it again. */
const openAgain = (event: MouseEvent<HTMLAnchorElement>) => { if (event.currentTarget.hash && location.hash === event.currentTarget.hash) openFromHash(event) }

export function EmotesPage({ page, draft, method }: Parts & { page: EmotesPayload }) {
  useOpenFromHash()
  const [first, second] = page.rows
  const detailed = page.rows.filter((row) => row.detail)
  // The names most of these chats share come first: a reader looks for those.
  const missing = [...page.leftOut].sort((a, b) => b.chats.length - a.chats.length)
  const typed = page.rows.filter((row) => alsoTyped(row.code)).map((row) => row.code)
  const place = (row: EmoteRow) => page.rows.findIndex((other) => other.uses === row.uses) + 1
  const feelings = page.feelings ?? []
  const [find, setFind] = useState('')
  const findRef = useRef<HTMLInputElement>(null)
  const wanted = find.trim().toLowerCase()
  const has = (...said: string[]) => said.join(' ').toLowerCase().includes(wanted)
  const rowId = (row: EmoteRow) => `rank-${page.rows.indexOf(row) + 1}`
  const placeOf = (row: EmoteRow) => row.path ?? `#${row.detail ? `emote-${row.detail.slug}` : rowId(row)}`
  const groups = [
    ...feelings.map((group) => ({ name: group.name, emotes: group.emotes.filter((emote) => has(emote.code, emote.short, group.name)) })),
    // An emote we only rank can still be looked for by name.
    ...(wanted ? [{ name: 'Also in the ranking', emotes: page.rows.filter((row) => has(row.code) && !feelings.some((group) => group.emotes.some((emote) => emote.code === row.code))).map((row) => ({ code: row.code, short: `${short(row.uses)} uses`, href: placeOf(row), imageUrl: row.imageUrl })) }] : []),
  ].filter((group) => group.emotes.length > 0)
  const matches = groups.reduce((sum, group) => sum + group.emotes.length, 0)
  const listed = feelings.reduce((sum, group) => sum + group.emotes.length, 0)
  const left = missing.length > 0 && <p className="data-proof">{missing.length > 3 ? `${missing[0].code}, ${missing[1].code} and ${missing.length - 2} more aren’t` : `${list(missing.map((item) => item.code))} ${missing.length > 1 ? 'aren’t' : 'isn’t'}`} ranked. <a href="#left-out" onClick={openAgain}>See why</a></p>
  return <article className="wp">
    <Crumbs links={[['/', 'Home']]} here="Twitch emotes" />
    {draft}
    <h1>{page.heading}</h1>
    {feelings.length > 0 && <>
      <p className="wp-note wp-sub">{listed} emotes you’ll see in big Twitch chats, sorted by what people say with them.</p>
      <FindBox label="Find an emote or a feeling" value={find} onChange={setFind} inputRef={findRef} />
      <p className="wp-note wp-sub wp-found" role="status">{!wanted ? '' : matches ? `${matches} ${matches > 1 ? 'emotes' : 'emote'} found.` : `No emote like that here yet. Try a feeling, such as ${feelings[0]!.name.toLowerCase()}.`}</p>
    </>}
    {!wanted && <section className="wp-box wp-gap" aria-labelledby="most-used"><div className="wp-head"><h2 id="most-used">Most used</h2><span>{page.period}</span></div>
      <div className="wp-tops">{page.rows.slice(0, 6).map((row) => <a key={row.code} href={placeOf(row)} onClick={openAgain}><span className="wp-pic"><Picture url={row.imageUrl} code={row.code} size={64} eager fit /></span><b>{row.code}</b><span>{short(row.uses)} uses</span></a>)}</div>
      <div className="wp-under">{left}<a className="wp-more" href="#ranking" onClick={openAgain}>See the full ranking</a></div>
    </section>}
    <div className="wp-feelings">{groups.map((group) => <section key={group.name} className="wp-box"><h2>{group.name}</h2>
      <ul>{group.emotes.map((emote) => <li key={emote.code}><a href={emote.href} onClick={openAgain}><span className="wp-pic"><Picture url={emote.imageUrl} code={emote.code} size={40} fit /></span><span><b>{emote.code}</b><span>{emote.short}</span></span></a></li>)}</ul></section>)}</div>
    {wanted && <button type="button" className="wp-more" onClick={() => { setFind(''); findRef.current?.focus() }}>Clear search</button>}

    <details className="wp-box wp-fold" open={feelings.length === 0}><summary><h2>The full ranking</h2></summary><div className="public-document data-page">
    <p className="data-answer"><strong>{first.uses === second.uses ? `${first.code} and ${second.code} were used most` : `${first.code} was used most`}</strong>{missing.length > 0 && ', of the emotes we could count'}: {count(first.uses)} times{first.uses === second.uses ? ' each' : ` in ${first.allChats} chats`}.</p>
    <TypedToo code={first.code} />
    <section aria-labelledby="ranking"><h2 id="ranking">The top {page.rows.length}</h2>
      <div className="recap-table-wrap"><table className="recap-table data-table data-table--ranking"><caption className="usual-sr">Emotes by uses, {page.period}</caption><thead><tr><th scope="col">Emote</th><th scope="col">Counted under</th><th scope="col" className="is-number">Uses counted</th><th scope="col" className="is-number">Chats with at least 50 uses</th><th scope="col">Highest rate per 1,000 messages</th></tr></thead>
        <tbody>{page.rows.map((row, index) => <tr key={row.code} id={rowId(row)}>
          <th scope="row" data-label="Emote"><span className="data-table__emote"><span className="data-table__place">{place(row)}</span><Picture url={row.imageUrl} code={row.code} size={28} eager={index < 8} />{row.detail ? <a href={`#emote-${row.detail.slug}`} onClick={openAgain}>{row.code}</a> : row.code}</span></th>
          <td data-label="Counted under">{list(row.providers.map((provider) => SERVICE[provider]))}</td>
          <td data-label="Uses counted" data-unit="uses" className="is-number is-main">{count(row.uses)}</td>
          <td data-label="Chats with at least 50 uses" className="is-number">{row.chats} of {page.window.chats}</td>
          <td data-label="Highest rate per 1,000"><Name chat={row.top} /> <span className="data-table__rate">{perK(row.top.perThousand)}</span></td>
        </tr>)}</tbody></table></div>
      <p className="recap-section-note">To be listed, an emote needs at least 50 uses in at least four of the chats, and at least one letter from A to Z in its name. So we don’t rank names like &lt;3 or ???, however often they’re used. Uses of one name count together, whichever service it came from and however it’s capitalized.</p>
      {typed.length > 0 && <p className="recap-section-note">People also just type {list(typed)}, so those counts can include more than the emote.</p>}
      <p className="recap-section-note">These counts are fixed to {page.period}.{emotesPageEnabled() && <> <a href={EMOTES_PATH}>The live Emotes page</a> covers the last 24 hours.</>}</p>
    </section>
    {missing.length > 0 && <section aria-labelledby="left-out"><h2 id="left-out">Emotes we left out</h2>
      <p>Each of these reached 50 uses in at least four chats. But some saved minutes from the chats below hold its name twice with the same count, and we can’t tell if that is one emote or two. So we don’t give it a total or a place.</p>
      <ul className="data-left">{missing.map((item) => <li key={item.code}>{item.path ? <a href={item.path}>{item.code}</a> : <span>{item.code}</span>} <span className="data-chips__share">{list(item.chats.map((chat) => chat.name))}</span></li>)}</ul>
    </section>}
    {detailed.length > 0 && <section aria-labelledby="by-code"><h2 id="by-code">Who used each one</h2>
      <p>The five chats with the highest rate for {detailed.length} of the emotes above. Busy minutes are likelier to include any emote, so one can turn up in them without being the reason.</p>
      <div className="data-details">{detailed.map((row) => <EmoteDetail key={row.code} row={row} />)}</div>
    </section>}
    </div></details>
    <details className="wp-box wp-fold"><summary><h2>How we counted, and how to quote it</h2></summary><div className="public-document data-page">{method}</div></details>
    <p className="wp-foot">We count emotes in {page.window.chats} big Twitch chats, in {count(page.window.streams)} streams from {page.period}. Each saved minute keeps only its most used emotes, so the real numbers are higher.</p>
  </article>
}
