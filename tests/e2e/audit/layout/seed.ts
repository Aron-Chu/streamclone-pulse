import type { Page } from '@playwright/test'

export interface SeedMoment {
  channel: string; title: string; streamId?: string; vodId?: string | null; offset: number
  /** hours ago */ ago: number; note?: string; picture?: boolean; history?: boolean; saved?: boolean
}

export const ONE: SeedMoment[] = [
  { channel: 'ohnepixel', title: 'Chart minute', streamId: '123456789', vodId: '2806037629', offset: 2722, ago: 2, picture: true, history: true },
]

export const SIX: SeedMoment[] = [
  { channel: 'ohnepixel', title: 'Chart minute', streamId: '123456789', vodId: '2806037629', offset: 2722, ago: 2, picture: true, history: true, saved: true },
  { channel: 'xqc', title: 'Chat exploded when the round ended on a clutch defuse in overtime', streamId: '223456789', vodId: '2806037630', offset: 5400, ago: 5, picture: true, history: true, saved: true, note: 'Clip this for the weekly recap – check the audio first.' },
  { channel: 'caedrel', title: 'Peak', streamId: '323456789', vodId: null, offset: 830, ago: 8, history: true, saved: true },
  { channel: 'kaicenat', title: 'Emote wave', streamId: '423456789', vodId: '2806037632', offset: 12000, ago: 24 * 9, picture: true, history: true, saved: true },
  { channel: 'hasanabi', title: 'Top moment #3', streamId: '523456789', vodId: '2806037633', offset: 61, ago: 30, history: true, saved: false },
  { channel: 'a_really_long_channel_name_x', title: 'Chart minute', streamId: '623456789', vodId: '2806037634', offset: 99999, ago: 50, picture: true, history: true, saved: true },
]

/**
 * Writes a signed-out device's My Moments straight into the extension's own
 * IndexedDB (same origin as the worker), plus a picture per moment that asks
 * for one. Run on an extension page; reload My Moments afterwards.
 */
export async function seedMyMoments(page: Page, moments: SeedMoment[], captureHistory = true) {
  await page.evaluate(async ({ moments, captureHistory }) => {
    const now = Date.now()
    const scope = 'https://api.streampulse.stream|local'
    const idOf = (m: any) => `${m.channel}:${m.streamId || m.vodId}:${Math.floor(m.offset)}`
    const history = moments.filter(m => m.history).map(m => {
      const at = now - m.ago * 3600_000
      return { id: idOf(m), channel: m.channel, title: m.title, vodId: m.vodId ?? null, streamId: m.streamId, offsetSeconds: m.offset,
        availability: 'available', note: '', jumpedAt: at, historyExpiresAt: now + 25 * 86400_000 }
    }).sort((a, b) => a.jumpedAt - b.jumpedAt)
    const bookmarks = moments.filter(m => m.saved).map((m, i) => {
      const at = new Date(now - m.ago * 3600_000 - 60_000).toISOString()
      return { id: `local:00000000-0000-4000-8000-00000000000${i}`, login: m.channel, ...(m.streamId ? { streamId: m.streamId } : {}), ...(m.vodId ? { vodId: m.vodId } : {}),
        offsetSeconds: m.offset, label: m.title, notes: '', source: 'extension', createdAt: at, updatedAt: at }
    })
    const notes: Record<string, string> = {}
    moments.forEach((m, i) => { if (m.note) { notes[idOf(m)] = m.note; if (m.saved) notes[`local:00000000-0000-4000-8000-00000000000${moments.filter(x => x.saved).indexOf(m)}`] = m.note } })
    const data = { preferences: { captureHistory, retentionDays: 30 }, epoch: now - 10 * 86400_000, history, notes, bookmarks }
    const open = (name: string, store: string, keyPath?: string) => new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name, 1)
      r.onupgradeneeded = () => { keyPath ? r.result.createObjectStore(store, { keyPath }) : r.result.createObjectStore(store) }
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error)
    })
    const put = (db: IDBDatabase, store: string, value: unknown, key?: string) => new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite'); key === undefined ? tx.objectStore(store).put(value) : tx.objectStore(store).put(value, key)
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error)
    })
    const personal = await open('pulse-my-moments-v1', 'personal')
    await put(personal, 'personal', data, scope); personal.close()
    const pics = await open('pulse-moment-pictures-v1', 'pictures', 'key')
    const hues = [200, 280, 20, 140, 330, 60]
    let n = 0
    for (const m of moments) {
      if (!m.picture) continue
      const c = new OffscreenCanvas(320, 180); const g = c.getContext('2d')!
      const grad = g.createLinearGradient(0, 0, 320, 180); grad.addColorStop(0, `hsl(${hues[n % 6]} 60% 35%)`); grad.addColorStop(1, `hsl(${hues[n % 6] + 40} 60% 15%)`)
      g.fillStyle = grad; g.fillRect(0, 0, 320, 180); g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.fillText(m.channel.slice(0, 14), 16, 100)
      const image = await c.convertToBlob({ type: 'image/png' })
      const identity = idOf(m)
      await put(pics, 'pictures', { key: `${scope}\n${identity}`, scope, identity, image, offset: m.offset, savedAt: now - n * 1000, bytes: image.size })
      n++
    }
    pics.close()
  }, { moments, captureHistory })
}
