import { expect, type Worker } from '@playwright/test'

/**
 * The address each new tab was sent to, as the browser's tabs API reports it.
 *
 * `page.url()` answers a different question: where the tab ended up. With
 * Twitch blocked, a tab sent to the right stream ends on an error page. This
 * proves which address the extension asked for. It says nothing about whether
 * the page then loads.
 */
export async function recordTabDestinations(worker: Worker): Promise<{ expectOnly: (url: string) => Promise<void> }> {
  await worker.evaluate(() => {
    const scope = globalThis as unknown as { tabDestinations?: Record<number, string[]> }
    if (scope.tabDestinations) return
    const seen: Record<number, string[]> = scope.tabDestinations = {}
    const opened = new Set<number>()
    const note = (tab: chrome.tabs.Tab) => {
      if (tab.id === undefined || !opened.has(tab.id)) return
      const list = seen[tab.id] ??= []
      for (const url of [tab.pendingUrl, tab.url]) if (url && /^https?:/.test(url) && !list.includes(url)) list.push(url)
    }
    chrome.tabs.onCreated.addListener(tab => { if (tab.id !== undefined) opened.add(tab.id); note(tab) })
    chrome.tabs.onUpdated.addListener((_id, _change, tab) => note(tab))
  })
  const read = () => worker.evaluate(() => Object.values((globalThis as unknown as { tabDestinations: Record<number, string[]> }).tabDestinations))
  return {
    /** Exactly one web tab opened, and it was only ever sent to this address. */
    expectOnly: async url => {
      await expect.poll(async () => (await read()).length, { message: 'a tab was sent somewhere' }).toBeGreaterThan(0)
      expect(await read()).toEqual([[url]])
    },
  }
}
