import { readPrivateRecord, writePrivateRecord } from './privateExtensionStorage.ts'

/**
 * Accounts this browser signed out of whose local copy is still to be deleted:
 * `copy` is the watched history and notes with their pictures, `pictures` is
 * what is left once the history and notes are gone. Written before the sign-in
 * is cleared and removed only after the deletion succeeded, so a worker that
 * stops in between, or storage another page holds, never brings the copy back
 * when the same account signs in again. The two steps are kept apart so that
 * pictures that cannot be deleted never cost what is watched after signing in
 * again. It keeps the account id and nothing else, in extension-origin storage
 * beside the account record.
 */
const FORGET_KEY = 'account-data-forgets-v1'
export type OwedForget = 'copy' | 'pictures'
const parse = (value: unknown): Map<string, OwedForget> => new Map(Object.entries(value && typeof value === 'object' && !Array.isArray(value) ? value : {})
  .filter((entry): entry is [string, OwedForget] => entry[1] === 'copy' || entry[1] === 'pictures'))

/** One change at a time: sign-out and the deletion run in different queues. */
let changing: Promise<unknown> = Promise.resolve()
function change(update: (owed: Map<string, OwedForget>) => void): Promise<void> {
  const run = changing.then(async () => {
    const owed = parse(await readPrivateRecord(FORGET_KEY))
    update(owed)
    await writePrivateRecord(FORGET_KEY, owed.size ? Object.fromEntries(owed) : null)
  })
  changing = run.catch(() => undefined)
  return run
}
/** What is still to be deleted, by account. Rejects when storage cannot say. */
export async function owedAccountForgets(): Promise<Map<string, OwedForget>> {
  await changing
  return parse(await readPrivateRecord(FORGET_KEY))
}
export const oweAccountForget = (accountId: string): Promise<void> => change(owed => { owed.set(accountId, 'copy') })
/** The history and notes are gone; only pictures are left. */
export const accountCopyForgotten = (accountId: string): Promise<void> => change(owed => { if (owed.has(accountId)) owed.set(accountId, 'pictures') })
/** Everything is gone. A sign-out that came meanwhile still owes its own copy. */
export const settleAccountForget = (accountId: string): Promise<void> => change(owed => { if (owed.get(accountId) === 'pictures') owed.delete(accountId) })
