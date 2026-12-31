import { useCallback, useEffect, useRef, useState } from 'react'
import type { LibraryCommand, LibraryMoment, LibraryRepository, MomentReference } from '../ui/library/model.ts'
import type { MomentContext, MomentContextState } from '../ui/library/MomentPreview.tsx'
import type { MomentPresentation } from '../ui/library/MomentMedia.tsx'
import { MY_MOMENTS_CHANGED, type MyMomentsCommand, type MyMomentsSnapshot } from '../shared/myMoments.ts'
import { momentIdentity } from '../background/myMomentsStore.ts'
import { momentPictures, type SavedPicture } from '../shared/momentPictureStore.ts'
import { getMomentPicturesEnabled } from '../shared/storage.ts'

/*
 * My Moments' data on an extension page: the worker's snapshot and changes,
 * each moment's minute and its kept picture. The StreamPulse page
 * (MyMomentsPage) and the Settings window's framed My Moments
 * (src/windowFrame/) both read through these, so the frame carries none of
 * the page's workspace.
 */

/** Only a reference's own fields cross to the worker: a row's note, dates and other enrichment stay here. */
function reference(r: MomentReference): MomentReference {
  const { id, channel, title, vodId, streamId, offsetSeconds, vodOriginDeltaSeconds, availability } = r
  return { id, channel, title, vodId, streamId, offsetSeconds, ...(vodOriginDeltaSeconds === undefined ? {} : { vodOriginDeltaSeconds }), availability }
}
/** Worker sentences written for people; anything else is told in one of the lines below. */
const WORKER_SENTENCE = /^(My Moments is|Device connection|Your Pulse account|Added \d|Could not add to your account|Sign in|Connect a Pulse|Bookmark unavailable|That save|Synced History|Do that on the StreamPulse page)/
/**
 * What failed, in words (F9): a full browser, StreamPulse out of reach, or a
 * change or load that did not go through. Never "check your connection" when
 * the connection was fine.
 */
export function myMomentsProblem(raw: unknown, change: boolean): string {
  const text = typeof raw === 'string' ? raw : raw instanceof Error ? raw.message : ''
  if (/allowance|quota/i.test(text)) return 'This browser’s storage is full. Remove or export some saves.'
  if (WORKER_SENTENCE.test(text)) return text
  if (/reach StreamPulse|extension_api_|fetch|network|timeout|account_temporarily_unavailable|\b5\d\d\b/i.test(text)) return 'Couldn’t reach StreamPulse. Your saves on this browser are safe.'
  return change ? 'Couldn’t save that. Try again.' : 'Couldn’t load your moments. Try again.'
}
/** The My Moments parts open on this page. A change in one (Clear history, the History switch) is read again by the others. */
const openParts = new Set<() => void>()
export function createMyMomentsRepository(): LibraryRepository {
  let scope: string | undefined
  let own: (() => void) | undefined
  async function request(command?: LibraryCommand): Promise<MyMomentsSnapshot> {
    if (command && (!scope || ['interaction', 'create-collection'].includes(command.kind))) throw new Error('This action is unavailable.')
    if (command?.kind === 'save' || command?.kind === 'remove-visit') command = { ...command, reference: reference(command.reference) }
    if (command?.kind === 'restore-visit') command = { ...command, reference: reference(command.reference) }
    let result: { type?: string; snapshot?: MyMomentsSnapshot; error?: unknown } | undefined
    try {
      result = await chrome.runtime.sendMessage(command
        ? { type: 'MY_MOMENTS', action: 'mutate', scope, command: command as MyMomentsCommand }
        : { type: 'MY_MOMENTS', action: 'load' })
    } catch (error) { throw new Error(myMomentsProblem(error, !!command)) }
    if (result?.type !== 'MY_MOMENTS' || !result.snapshot?.production) throw new Error(myMomentsProblem(result?.error, !!command))
    scope = result.snapshot.scope
    if (command) for (const changed of [...openParts]) if (changed !== own) changed()
    return result.snapshot
  }
  return {
    load: () => request(),
    execute: command => request(command),
    subscribe: onChange => {
      // Only the worker says so; a Twitch tab's content script carries a tab.
      const heard = (message: unknown, sender: chrome.runtime.MessageSender) => {
        if ((message as { type?: unknown } | null)?.type === MY_MOMENTS_CHANGED && !sender.tab) onChange()
      }
      own = onChange
      openParts.add(onChange)
      chrome.runtime.onMessage.addListener(heard)
      return () => { openParts.delete(onChange); chrome.runtime.onMessage.removeListener(heard) }
    },
    export: async () => {
      const snapshot = await request()
      const bookmarksState = snapshot.bookmarksState
        ?? (snapshot.bookmarksAvailable ? 'ready' : 'error')
      const { scope: _scope, ...data } = snapshot
      return JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        exportScope: bookmarksState === 'ready' ? 'complete' : 'device-local',
        cloudBookmarks: bookmarksState === 'ready' ? 'included' : 'not-included',
        ...data,
      }, null, 2)
    },
  }
}

type MinuteRead = { kind: 'ready'; value: MomentContext } | { kind: 'none' } | { kind: 'failed' }

/** At most this many minute reads at once (F1): a long page asks a few rows at a time. */
const MINUTE_ASKS = 4

/**
 * Asks the worker for one moment's minute. A minute StreamPulse doesn't have is
 * "none"; a read that failed (the worker's error, no answer) is "failed", which
 * is asked again later (F1).
 */
async function readMomentMinute(streamId: string, offsetSeconds: number): Promise<MinuteRead> {
  try {
    const result = await chrome.runtime.sendMessage({ type: 'MOMENT_MINUTE', streamId, offsetSeconds })
    if (result?.type !== 'MOMENT_MINUTE' || result.error) return { kind: 'failed' }
    return result.context ? { kind: 'ready', value: result.context as MomentContext } : { kind: 'none' }
  } catch { return { kind: 'failed' } }
}

/**
 * Preview's chat, emotes and viewers for the moments a list page shows. A
 * bookmark keeps only a label, so each moment's minute is read from the public
 * minutes API by stream id and offset when its page is listed, four at a time.
 * Moments that share a minute share the read. A moment without a stream id has
 * none. A read that failed is asked again when the moment is listed again or
 * its Preview opens (`first` puts that ask at the front). The Settings window's
 * framed My Moments (src/windowFrame/) reads its minutes the same way.
 */
export function useMomentMinutes() {
  const [contexts, setContexts] = useState<Record<string, MomentContextState>>({})
  const reads = useRef(new Map<string, Promise<MinuteRead>>())
  const asked = useRef(new Set<string>())
  const waiting = useRef<Array<() => void>>([])
  const running = useRef(0)
  const show = useCallback((moments: readonly LibraryMoment[], first = false) => {
    const wanted = moments.filter(moment => !asked.current.has(moment.id) && /^\d{1,20}$/.test(moment.streamId ?? '')
      && moment.offsetSeconds !== null && Number.isFinite(moment.offsetSeconds) && moment.offsetSeconds >= 0)
    if (!wanted.length) return
    setContexts(current => ({ ...current, ...Object.fromEntries(wanted.map(moment => [moment.id, { kind: 'loading' } as const])) }))
    const queued = (streamId: string, offsetSeconds: number) => new Promise<MinuteRead>(resolve => {
      const run = () => {
        running.current += 1
        void readMomentMinute(streamId, offsetSeconds).then(resolve).finally(() => {
          running.current -= 1
          waiting.current.shift()?.()
        })
      }
      if (running.current < MINUTE_ASKS) run()
      else if (first) waiting.current.unshift(run)
      else waiting.current.push(run)
    })
    for (const moment of wanted) {
      asked.current.add(moment.id)
      const streamId = moment.streamId!, offsetSeconds = Math.floor(moment.offsetSeconds!)
      const key = `${streamId}|${offsetSeconds}`
      let read = reads.current.get(key)
      if (!read) { read = queued(streamId, offsetSeconds); reads.current.set(key, read) }
      const mine = read
      void mine.then(result => {
        if (result.kind === 'failed') {
          asked.current.delete(moment.id)
          if (reads.current.get(key) === mine) reads.current.delete(key)
        }
        setContexts(current => ({ ...current,
          [moment.id]: result.kind === 'ready' ? { kind: 'ready', value: result.value }
            : result.kind === 'failed' ? { kind: 'unavailable', reason: 'Couldn’t reach StreamPulse.', failed: true }
              : { kind: 'unavailable', reason: 'No measured minute for this moment.' } }))
      })
    }
  }, [])
  return { contexts, show }
}

/**
 * Pictures kept on this device with the moments a list page shows: the frame
 * a Twitch tab held when the moment was saved or watched. Read when the page
 * lists them; their object URLs go when the page closes. A moment that had
 * none is looked up again the next time it is listed. `looked`: moments whose
 * look-up has answered, so a row can say it has no picture (the framed My
 * Moments, src/windowFrame/, shows this page's pictures the same way).
 */
export function useSavedPictures() {
  const [presentations, setPresentations] = useState<Record<string, MomentPresentation>>({})
  const [looked, setLooked] = useState<ReadonlySet<string>>(() => new Set())
  // The rows last listed: a picture that arrives later is looked for among them.
  const listed = useRef<readonly LibraryMoment[]>([])
  const found = useRef(new Set<string>())
  // Pictures this page has shown. A bookmark removed and brought back by Undo
  // lost its picture with it; this puts it back. Account changes remount the page.
  const held = useRef(new Map<string, SavedPicture>())
  const urls = useRef<string[]>([])
  useEffect(() => () => { for (const url of urls.current) URL.revokeObjectURL(url) }, [])
  /**
   * `restore` puts back a picture an Undo lost. A refresh after the worker
   * stored a picture only looks for rows still without one, so it never brings
   * back a picture a remove elsewhere just dropped.
   */
  const lookUp = useCallback((moments: readonly LibraryMoment[], restore: boolean) => {
    const wanted = moments.filter(moment => moment.offsetSeconds !== null && (!found.current.has(moment.id) || (restore && held.current.has(momentIdentity(moment)))))
    if (!wanted.length) return
    void momentPictures.forMoments(wanted.map(momentIdentity)).then(async pictures => {
      const lost = restore ? [...new Set(wanted.map(momentIdentity))].filter(identity => !pictures.has(identity) && held.current.has(identity)) : []
      if (lost.length && await getMomentPicturesEnabled()) for (const identity of lost) {
        const picture = held.current.get(identity)!
        await momentPictures.attach(picture.scope, identity, picture.image, picture.offset, picture.savedAt)
        // The cap may take it straight back out; then it stays gone.
        if (await momentPictures.has(picture.scope, identity)) pictures.set(identity, picture)
        else held.current.delete(identity)
      }
      const next: Record<string, MomentPresentation> = {}
      for (const moment of wanted) {
        const picture = pictures.get(momentIdentity(moment))
        if (picture) held.current.set(picture.identity, picture)
        if (!picture || found.current.has(moment.id)) continue
        found.current.add(moment.id)
        const url = URL.createObjectURL(picture.image)
        urls.current.push(url)
        next[moment.id] = { image: { url, sampledOffsetSeconds: picture.offset } }
      }
      if (Object.keys(next).length) setPresentations(current => ({ ...current, ...next }))
    }).catch(() => undefined).finally(() => setLooked(current => {
      const more = wanted.filter(moment => !current.has(moment.id))
      return more.length ? new Set([...current, ...more.map(moment => moment.id)]) : current
    }))
  }, [])
  const show = useCallback((moments: readonly LibraryMoment[]) => {
    listed.current = moments
    lookUp(moments, true)
  }, [lookUp])
  // The worker says when it stored a picture (or saved or removed a moment);
  // rows listed without one look again. A Twitch tab's content script carries a tab.
  useEffect(() => {
    const heard = (message: unknown, sender: chrome.runtime.MessageSender) => {
      if ((message as { type?: unknown } | null)?.type === MY_MOMENTS_CHANGED && !sender.tab) lookUp(listed.current, false)
    }
    chrome.runtime.onMessage.addListener(heard)
    return () => chrome.runtime.onMessage.removeListener(heard)
  }, [lookUp])
  return { presentations, show, looked }
}
