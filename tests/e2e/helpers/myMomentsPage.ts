import type { Page } from '@playwright/test'
import { expect } from './testFixtures.ts'

/**
 * The StreamPulse page's My Moments (★M1): one page with no tabs. Saved is a
 * grid of the settings window's cards, History a list of its rows, and each
 * one's ··· opens a small menu (Copy link, Note, Save, Analytics, Remove).
 */
export const savedCards = (page: Page) => page.locator('.pl-mm-grid > .pulse-mm-card')
export const historyRows = (page: Page) => page.locator('.pulse-mm-past > .pulse-mm-row')

/** Opens the ··· of a Saved card (or a History row) by its moment's title, and returns the open menu. */
export async function openMomentMenu(page: Page, title: string, where: 'saved' | 'history' = 'saved') {
  const list = page.locator(where === 'saved' ? '.pl-mm-grid' : '.pulse-mm-past')
  await list.getByRole('button', { name: `More for ${title}`, exact: true }).click()
  const menu = page.locator('.pl-mm-menu')
  await expect(menu).toBeVisible()
  return menu
}

/**
 * Cards and rows show no note; the search line finds a moment by its note.
 * With a title, that Saved card must match; with null, nothing may. Leaves the search empty.
 */
export async function expectNote(page: Page, note: string, title: string | null) {
  const search = page.getByRole('searchbox', { name: 'Search moments' })
  await search.fill(note)
  if (title) await expect(savedCards(page).filter({ hasText: title })).toBeVisible()
  else await expect(page.getByRole('heading', { name: 'No matching moments', exact: true })).toBeVisible()
  await search.fill('')
}
