/**
 * The streamer page that says what is usual there (a channel page whose manifest entry has `usual`).
 *
 * Every sentence about the pattern names the dates it covers and is in the past tense. The served file can stay
 * online long after its numbers go stale, with nothing to rebuild it, and a dated sentence is still true then.
 * src/lib/usualLocalTime.ts adds the reader's own clock, and takes every clock away once the pattern is over 14 days old.
 */
import { avatarInitials, escapeHtml, heroAvatarUrl, PROVIDER_LABELS, recapDate, recapHeading, replayOffsetSeconds, replayUrl, SITE_ORIGIN, timestamp } from './recap-pilot.mjs'
import { clockDistance, clockWords, dayWords, lengthWords, periodWords, STEADY_WITHIN_MINUTES, USUAL_ZONES, WEEK_DAYS, zoneClock } from './usual-times.mjs'

const count = value => value.toLocaleString('en-US')
const day = iso => recapDate(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
/** The date a stream began on, on the page's own clock, so a 7 PM start is never dated a day late in UTC. */
const localDate = (iso, timeZone) => `<time datetime="${escapeHtml(iso)}" data-usual-date>${escapeHtml(new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(new Date(iso)))}</time>`
/** A clock time the app moves to the reader's own clock; the page as served keeps the labeled reference one. */
const localClock = (iso, timeZone) => `<time datetime="${escapeHtml(iso)}" data-usual-clock>${clockWords(zoneClock(Date.parse(iso), timeZone).minute)}</time>`
const zone = facts => USUAL_ZONES[facts.timeZone]
const period = facts => periodWords(facts.firstDate, facts.lastDate)
/** The usual start on the other clocks: "7:00 PM ET" says little to a viewer in Berlin. */
function otherClocks(facts) {
  const start = Date.parse(facts.last.startedAt)
  const offset = facts.usualMinute - zoneClock(start, facts.timeZone).minute
  return Object.entries(USUAL_ZONES).filter(([timeZone]) => timeZone !== facts.timeZone)
    .map(([timeZone, { place }]) => `${clockWords((zoneClock(start, timeZone).minute + offset + 2880) % 1440)} in ${place}`)
}
/** "mostly Monday to Friday", but never "mostly every day". */
const onDays = (days, tag) => { const word = tag ? `<${tag}>${days}</${tag}>` : days; return days === 'every day' ? (tag ? `<${tag}>nearly ${days}</${tag}>` : `nearly ${days}`) : `mostly ${word}` }
const ordinal = value => ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][value - 1] ?? `${value}${[11, 12, 13].includes(value % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][value % 10] ?? 'th'}`
const wordList = list => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`
const steadyNow = page => page.usual.facts.steady && page.usual.facts.fresh

/** The title and description follow the facts, so a page never asks "when" and then can't say. */
export function usualMetadata(page) {
  const { facts } = page.usual
  const name = page.displayName
  if (!steadyNow(page)) return { heading: recapHeading(page), title: page.title, description: page.description }
  const days = dayWords(facts.usualDays)
  return {
    heading: `When does ${name} stream?`,
    title: `When does ${name} stream? Usual times and chat stats — StreamPulse`,
    description: `${name} usually went live around ${clockWords(facts.usualMinute)} ${zone(facts).short}${days ? `, ${onDays(days)}` : ''}, in ${facts.within} of ${facts.total} streams from ${period(facts)}. See chat speed, top emotes and the busiest minutes.`,
  }
}

function answerMarkup(page) {
  const { facts } = page.usual
  const name = escapeHtml(page.displayName)
  if (!facts.fresh) {
    return `<p class="usual-answer">No new streams measured since ${day(facts.last.startedAt)}, so this page no longer says what is usual. It shows the last ones we have.</p>`
  }
  const days = dayWords(facts.usualDays)
  // The app rewrites this line when it is out of date; until then it is the plain date of the last measurement.
  const asOf = `<span data-usual-fresh-until="${facts.freshUntil}">Last measured stream: ${localDate(facts.last.startedAt, facts.timeZone)}.</span>`
  if (!facts.steady) {
    return `<p class="usual-answer">From ${period(facts)}, ${name} had <strong>no steady start time</strong>. The closest was around ${clockWords(facts.usualMinute)} ${zone(facts).short}, and only ${facts.within} of ${facts.total} streams began within an hour of it.${days ? ` Streams were ${onDays(days)}.` : ''}</p><p class="usual-clocks">${asOf}</p>`
  }
  return `<p class="usual-answer">From ${period(facts)}, ${name} usually went live around <strong>${clockWords(facts.usualMinute)} ${zone(facts).short}</strong>${days ? `, ${onDays(days, 'strong')}` : ', on no fixed days'}.</p><p class="usual-local" data-usual-start data-minute="${facts.usualMinute}" data-days="${facts.usualDays.join(',')}" data-zone="${escapeHtml(facts.timeZone)}" data-at="${escapeHtml(facts.last.startedAt)}">Reference clock: ${zone(facts).long}, ${zone(facts).place}.</p><p class="usual-proof">${facts.within} of the ${facts.total} streams began within an hour of that, and they usually ran ${lengthWords(facts.lengthMinutes)}.</p><p class="usual-clocks">${asOf}</p>`
}

/** A row per weekday, a bar per stream: the reader sees how often the pattern held, not just that it does. */
function weekMarkup(page, links) {
  const { facts } = page.usual
  // The day is cut where streams rarely are: the axis starts about six hours before the usual start.
  const axisStart = ((Math.floor((facts.usualMinute - 330) / 180) * 180) % 1440 + 1440) % 1440
  const at = minute => (((minute - axisStart) % 1440) + 1440) % 1440 / 14.4
  const hours = [0, 6, 12, 18].map(offset => (axisStart / 60 + offset) % 24)
  const hourLabel = hour => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`
  const ticks = hours.map((hour, index) => `<span style="left:${index * 25}%">${hourLabel(hour)}</span>`).join('')
  const band = facts.steady
    ? `<span class="usual-week__band" style="left:${at(facts.usualMinute - STEADY_WITHIN_MINUTES).toFixed(2)}%;width:${(STEADY_WITHIN_MINUTES * 2 / 14.4).toFixed(2)}%"></span>` : ''
  let anyCut = false
  const rows = facts.days.map(({ name, weeks, starts }) => {
    // The four newest, oldest on top.
    const bars = starts.slice(-4).map((start, index) => {
      const left = at(start.minute)
      const length = (start.endMs - start.startMs) / 60_000 / 14.4
      const width = Math.max(0.6, Math.min(100 - left, length))
      // A stream still running where the chart ends fades out there, or it would read as a short one.
      const cut = left + length > 100
      anyCut ||= cut
      const off = facts.steady && Math.abs(clockDistance(start.minute, facts.usualMinute)) > STEADY_WITHIN_MINUTES
      return `<span class="usual-week__bar${off ? ' usual-week__bar--off' : ''}${cut ? ' usual-week__bar--cut' : ''}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;--lane:${index}"></span>`
    }).join('')
    const times = starts.map(start => clockWords(start.minute)).join(', ')
    return `<li class="usual-week__row"><span class="usual-week__day"><span aria-hidden="true">${name.slice(0, 3)}</span><span class="usual-sr">${name}: </span></span><span class="usual-week__track" aria-hidden="true">${band}${bars}</span><span class="usual-week__count"><strong>${weeks}</strong> of 4<span class="usual-week__unit"> weeks</span></span>${times ? `<span class="usual-sr">, started ${times} ${zone(facts).long}</span>` : ''}</li>`
  }).join('')
  const legend = (facts.steady
    ? '<span class="usual-legend__item"><span class="usual-key usual-key--band"></span>Within an hour of the usual start</span><span class="usual-legend__item"><span class="usual-key usual-key--bar"></span>One stream</span><span class="usual-legend__item"><span class="usual-key usual-key--off"></span>Started at another time</span>'
    : '<span class="usual-legend__item"><span class="usual-key usual-key--bar"></span>One stream</span>')
    + (anyCut ? '<span class="usual-legend__item"><span class="usual-key usual-key--cut"></span>Ran on past the edge</span>' : '')
  const schedule = `https://www.twitch.tv/${page.login}/schedule`
  return `<section aria-labelledby="usual-week-title"><h2 id="usual-week-title">When streams began</h2><div class="usual-week"><p class="usual-legend" aria-hidden="true">${legend}</p><div class="usual-week__axis" aria-hidden="true"><span class="usual-week__ticks">${ticks}</span></div><ul class="usual-week__rows">${rows}</ul></div><p class="recap-section-note">The chart is in ${zone(facts).long}${zone(facts).short === zone(facts).long ? '' : ` (${zone(facts).short})`}. If <a href="${escapeHtml(schedule)}" rel="noopener noreferrer">${escapeHtml(page.displayName)}’s schedule on Twitch</a> says something else, trust that.${links['/stream-times'] ? ` You can also <a href="${escapeHtml(links['/stream-times'])}">compare start times across big Twitch streamers</a>.` : ''}</p>${facts.steady ? `<p class="recap-section-note" data-usual-elsewhere>The usual start was ${otherClocks(facts).join(', ')}.</p>` : ''}</section>`
}

function chatMarkup(page, links) {
  const { facts } = page.usual
  const highest = Math.max(1, ...facts.hours)
  const columns = facts.hours.map((value, index) => `<li class="usual-hours__col${index === facts.busiestHour ? ' usual-hours__col--top' : ''}"><span class="usual-hours__value">${count(value)}<span class="usual-sr"> messages a minute in </span></span><span class="usual-hours__plot" aria-hidden="true"><span style="height:${Math.max(3, value / highest * 100).toFixed(1)}%"></span></span><span class="usual-hours__label"><span class="usual-sr">hour </span>${index + 1}</span></li>`).join('')
  const chart = facts.hours.length < 2 ? ''
    : `<h3 id="usual-hours-title">Messages a minute, by hour into the stream</h3><ol class="usual-hours" aria-labelledby="usual-hours-title">${columns}</ol><p class="recap-section-note">Each hour is the middle value across the streams that lasted that long.</p>`
  const viewers = facts.viewers ? ` A typical stream averaged ${count(facts.viewers.median)} viewers${facts.viewers.streams === facts.streams ? '' : `, of the ${facts.viewers.streams} with a viewer count`}.` : ''
  // An hour is called the fastest only when it clearly led the next one.
  const [first, second = 0] = [...facts.hours].sort((a, b) => b - a)
  const fastest = facts.hours.length > 1 && first >= second * 1.05 ? `, fastest in the ${ordinal(facts.busiestHour + 1)} hour` : ''
  const compare = links['/chat-report'] ? ` <a href="${escapeHtml(links['/chat-report'])}">See how that compares with other big chats</a>. That page covers different dates, so its numbers differ a little.` : ''
  return `<section aria-labelledby="usual-chat-title"><h2 id="usual-chat-title">Chat speed</h2><p>Chat usually moved at about <strong>${count(facts.rate)} messages a minute</strong>${fastest}.${viewers}${compare}</p>${chart}</section>`
}

function lastStreamMarkup(page) {
  const { facts } = page.usual
  const { last } = facts
  const compared = !facts.fresh ? '' : Math.abs(last.change) < 5 ? ' Chat moved about as fast as usual.'
    : ` Chat was <strong>${Math.abs(last.change)}% ${last.change > 0 ? 'faster' : 'slower'} than usual</strong>.`
  const moments = [...page.moments].sort((a, b) => b.chatCount - a.chatCount).slice(0, 3).map(moment => {
    const url = replayUrl(page, moment)
    const watch = url ? `<a class="recap-replay-btn" href="${escapeHtml(url)}" rel="noopener noreferrer">Watch ${timestamp(replayOffsetSeconds(page, moment))} on Twitch</a>` : ''
    return `<li id="moment-${moment.offsetSeconds}" class="recap-moment"><div class="recap-moment__body"><div class="recap-moment__head"><strong class="recap-moment__time">${timestamp(moment.offsetSeconds)}</strong> <span class="usual-moment__count">${count(moment.chatCount)} messages${moment.emoteCount === undefined ? '' : `, ${count(moment.emoteCount)} emotes`}</span></div>${watch}</div></li>`
  }).join('')
  const timeline = page.archived ? '' : `<div class="recap-actions"><a class="btn btn-secondary" href="/analytics/${page.login}/${last.streamId}">Open this stream’s timeline</a></div>`
  const guide = '<a href="/guides/twitch-vod-timestamps">make a link to an exact time</a>'
  const replays = page.replay ? `Replay links checked ${recapDate(page.replay.checkedAt)}. Twitch may remove them. You can also ${guide}.`
    : `We haven’t checked for a replay of this stream, so these have no links. If it has one, you can ${guide}.`
  return `<section aria-labelledby="usual-last-title"><h2 id="usual-last-title">Last measured stream</h2><p>${localDate(last.startedAt, facts.timeZone)}: ${lengthWords(Math.round(last.durationSeconds / 60))}, ${count(last.messages)} messages.${compared}</p><h3>Its busiest minutes</h3><ol class="recap-moments">${moments}</ol><p class="recap-section-note">Times are from the start of the stream. Giveaways and commands count too. ${replays}</p>${timeline}</section>`
}

function emotesMarkup(page, emotePages) {
  const { emotes, emotesPartial, emotesUnsettled = [] } = page.usual
  // A count that adds up several services says how much came from each.
  const from = ({ services }) => services.length === 1 ? `<span class="recap-emote__provider">${PROVIDER_LABELS[services[0].provider]}</span>`
    : `<span class="recap-emote__provider recap-emote__provider--split">${services.map(service => `${PROVIDER_LABELS[service.provider]} ${count(service.count)}`).join(', ')}</span>`
  const highest = Math.max(1, ...emotes.map(emote => emote.count))
  const rows = emotes.map(emote => `<li class="recap-emote"><div class="recap-emote__row"><span class="recap-emote__code">${emote.imageUrl ? `<img src="${escapeHtml(emote.imageUrl.replace(/\/4x\.webp$/, '/2x.webp').replace(/(betterttv\.net\/emote\/\w+)\/3x$/, '$1/2x').replace(/(emoticon\/\d+)\/4$/, '$1/2'))}" alt="" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}${emotePages[emote.code] ? `<a href="${escapeHtml(emotePages[emote.code])}">${escapeHtml(emote.code)}</a>` : escapeHtml(emote.code)}${from(emote)}</span><span class="recap-emote__count sc-tnum">${count(emote.count)} uses</span></div><div class="recap-emote__bar" aria-hidden="true"><span style="width:${Math.max(3, Math.round(emote.count / highest * 100))}%"></span></div></li>`).join('')
  const note = [
    emotesUnsettled.length ? `We left out ${wordList(emotesUnsettled.map(escapeHtml))}. In some saved minutes ${emotesUnsettled.length === 1 ? 'that name has' : 'those names have'} the same count twice, and we can’t tell if that is one emote or two.` : '',
    emotesPartial ? 'We only save each stream’s 15 most used emotes, so uses outside them aren’t in these counts.' : '',
    emotePages[''] ? `<a href="${escapeHtml(emotePages[''])}">See the most used emotes across big Twitch chats</a>. That page covers different dates, so its numbers differ.` : '',
  ].filter(Boolean).join(' ')
  return `<section aria-labelledby="usual-emotes-title"><h2 id="usual-emotes-title">${emotesUnsettled.length ? 'Emotes we could count' : 'Most used emotes'}</h2><ul class="recap-emotes">${rows}</ul>${note ? `<p class="recap-section-note">${note}</p>` : ''}</section>`
}

function recentMarkup(page) {
  const rows = page.usual.facts.recent.map(stream => {
    const date = localDate(stream.startedAt, page.usual.facts.timeZone)
    const link = page.archived ? date : `<a class="recap-recent__link" href="/analytics/${page.login}/${stream.streamId}">${date}</a>`
    return `<tr><td data-label="Stream">${link}</td><td data-label="Start (${zone(page.usual.facts).short})">${localClock(stream.startedAt, page.usual.facts.timeZone)}</td><td class="sc-tnum" data-label="Length">${lengthWords(Math.round(stream.durationSeconds / 60))}</td><td class="sc-tnum" data-label="Messages">${count(stream.messages)}</td></tr>`
  }).join('')
  return `<section class="recap-recent" aria-labelledby="usual-recent-title"><h2 id="usual-recent-title">Latest measured streams</h2><div class="recap-table-wrap"><table class="recap-table"><thead><tr><th scope="col">Stream</th><th scope="col" data-usual-clock-head>Went live (${zone(page.usual.facts).short})</th><th scope="col">Length</th><th scope="col">Messages</th></tr></thead><tbody>${rows}</tbody></table></div></section>`
}

/** The usual start on one shared clock, so pages written in different time zones can be compared. */
export function utcMinute(facts) {
  const start = Date.parse(facts.last.startedAt)
  return (zoneClock(start, 'UTC').minute + facts.usualMinute - zoneClock(start, facts.timeZone).minute + 2880) % 1440
}
/** Up to two other streamers who usually start within an hour of this one: a trait the two pages share. */
export function sameTimeStreamers(page, pages) {
  if (!steadyNow(page)) return []
  const apart = other => Math.abs(clockDistance(utcMinute(other.usual.facts), utcMinute(page.usual.facts)))
  return pages.filter(other => other.usual && other.login !== page.login && steadyNow(other) && apart(other) <= STEADY_WITHIN_MINUTES)
    .sort((a, b) => apart(a) - apart(b) || (a.path < b.path ? -1 : 1)).slice(0, 2)
}

function methodMarkup(page) {
  const { facts } = page.usual
  const steady = facts.fresh ? ' We say “usually” when at least 80% of streams began within an hour of the same time, the newer half still matched the older half, and the last one ended in the 14 days before this page was made. Start times are to the minute, and a stream that restarts within an hour counts once.' : ''
  return `<h2>How we measured</h2><p>These numbers come from ${facts.streams} ended streams, ${period(facts)}. We measured chat in ${Math.floor(facts.measuredShare * 100)}% of their minutes and left the rest out.${steady}</p><p class="recap-section-note">${page.localOnly ? 'Not checked by a person yet. Saved' : page.archived || !facts.fresh ? 'Snapshot' : 'Checked by a person'} ${recapDate(page.review.reviewedAt)}. We keep totals and never publish chat messages.</p>`
}

/** `emotePages`: an emote's own page by its code, the ranking under '', the other reports by path (scripts/data-pages.mjs). */
export function renderUsualSummary(page, pages = [], emotePages = {}) {
  const { facts } = page.usual
  const heading = escapeHtml(recapHeading(page))
  const separator = '<span class="recap-breadcrumb__sep" aria-hidden="true">›</span>'
  const breadcrumb = `<nav class="muted public-document__back recap-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a>${separator}<a href="/analytics">Analytics</a>${separator}<span aria-current="page">${escapeHtml(page.displayName)}</span></nav>`
  const picture = page.avatarUrl ? `<img src="${escapeHtml(heroAvatarUrl(page.avatarUrl))}" alt="" width="48" height="48" loading="eager" decoding="async" referrerpolicy="no-referrer" />` : ''
  const avatar = picture ? `<span class="recap-avatar" aria-hidden="true"><span class="recap-avatar__initials">${escapeHtml(avatarInitials(page.displayName))}</span>${picture}</span>` : ''
  const hero = `<header class="recap-hero">${avatar}<h1>${heading}</h1></header>`
  const local = page.localOnly ? `<p class="alert alert-warning" data-local-candidate><span><strong>Local draft, not published.</strong> ${page.usual.madeUp ? 'This streamer and every number here are made up.' : 'Measured numbers, waiting for a person to check them.'}</span></p>` : ''
  const others = sameTimeStreamers(page, pages)
  const related = others.length ? `<h2>Also started around ${clockWords(facts.usualMinute)} ${zone(facts).short}</h2><ul>${others.map(other => `<li><a href="${escapeHtml(other.path)}">${escapeHtml(other.displayName)}</a>, around ${clockWords(other.usual.facts.usualMinute)} ${zone(other.usual.facts).short}</li>`).join('')}</ul>` : ''
  const twitch = `<p class="usual-out"><a href="https://www.twitch.tv/${escapeHtml(page.login)}" rel="noopener noreferrer">Watch on Twitch</a></p>`
  return `<article class="public-document panel" data-recap-summary data-usual>${breadcrumb}${local}${hero}${answerMarkup(page)}${twitch}${facts.fresh ? weekMarkup(page, emotePages) + chatMarkup(page, emotePages) : ''}${lastStreamMarkup(page)}${emotesMarkup(page, emotePages)}${recentMarkup(page)}${methodMarkup(page)}${related}</article>`
}

/** No Event: a usual time is not an announced one. */
export function usualStructuredData(page) {
  return {
    '@context': 'https://schema.org', '@type': 'WebPage',
    name: page.title, description: page.description, url: `${SITE_ORIGIN}${page.path}`, dateModified: page.review.reviewedAt,
    breadcrumb: { '@type': 'BreadcrumbList', name: recapHeading(page), itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Analytics', item: `${SITE_ORIGIN}/analytics` },
      { '@type': 'ListItem', position: 3, name: page.displayName, item: `${SITE_ORIGIN}${page.path}` },
    ] },
  }
}
