import { normalizeLogin } from '../shared/login.ts'

/**
 * Which channel each VOD belongs to, as StreamPulse's server said when a
 * panel asked for that VOD's chart (GET_PULSE_VOD). A /videos/<id> address
 * names no channel, so the worker checks a VOD page's saves and History asks
 * against this (VOD_OWNER_BOUND). The panel learns its channel from that same
 * answer, so it never asks for one this hasn't heard.
 *
 * Kept in storage.session: it outlives a worker restart, ends with the
 * browser, and content scripts can't read it. A list, newest last: VOD ids are
 * integer-like keys, which an object would sort by number, not by age.
 */
const SESSION_KEY = 'vodOwners:v1'
/** The newest this many VODs; a panel asks again each time its page opens. */
export const VOD_OWNERS_KEPT = 64

type Owners = Array<[vodId: string, login: string]>

export interface VodOwnerStore {
  read: () => Promise<unknown>
  write: (owners: Owners) => Promise<void>
}

const sessionStore: VodOwnerStore = {
  read: async () => (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY],
  write: owners => chrome.storage.session.set({ [SESSION_KEY]: owners }),
}

const VOD_ID = /^\d{1,20}$/

function readOwners(raw: unknown): Owners {
  if (!Array.isArray(raw)) return []
  return raw.filter((entry): entry is [string, string] => Array.isArray(entry) && entry.length === 2
    && typeof entry[0] === 'string' && VOD_ID.test(entry[0]) && typeof entry[1] === 'string' && normalizeLogin(entry[1]) === entry[1])
}

// One change at a time, so two answers arriving together both stay.
let queue: Promise<void> = Promise.resolve()

/** Records the server's channel for a VOD. Anything not a VOD id and a login is ignored. */
export function rememberVodOwner(vodId: string, login: string | null | undefined, store: VodOwnerStore = sessionStore): Promise<void> {
  const owner = normalizeLogin(login ?? '')
  if (!VOD_ID.test(vodId) || !owner) return Promise.resolve()
  const run = queue.then(async () => {
    const owners = readOwners(await store.read().catch(() => null))
    const at = owners.findIndex(([id]) => id === vodId)
    if (at >= 0 && at === owners.length - 1 && owners[at]![1] === owner) return
    if (at >= 0) owners.splice(at, 1)
    owners.push([vodId, owner])
    await store.write(owners.slice(-VOD_OWNERS_KEPT))
  })
  queue = run.catch(() => undefined)
  return run
}

/** The channel the server named for this VOD, or null when it never did. */
export async function vodOwnerOf(vodId: string, store: VodOwnerStore = sessionStore): Promise<string | null> {
  if (!VOD_ID.test(vodId)) return null
  await queue
  const owners = readOwners(await store.read().catch(() => null))
  return owners.find(([id]) => id === vodId)?.[1] ?? null
}
