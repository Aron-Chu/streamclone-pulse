import type { SettingsHostSection } from '../shared/messages.ts'
import { lazySection, SectionLoading } from './lazySection.tsx'

/*
 * Supporter and Account, one module and the largest, loads its code the first time it
 * is needed: before the first render when the page opens on it, otherwise when
 * its rail item is pointed at, focused or opened. My Moments and Pulse ship
 * with the page, since the extension opens the page on them, and a section
 * loaded later would cost its opening a round of file loads.
 */
const supporterAccountSection = lazySection<{ view: 'looks' | 'account' }>(() => import('./SupporterAccountSection.tsx').then(module => module.SupporterAccountSection))

/** Starts loading a section's code; a promise while it loads (it never rejects), nothing once it is in. */
export function loadSection(section: SettingsHostSection): Promise<void> | undefined {
  return (section === 'supporter' || section === 'account') && !supporterAccountSection.ready() ? supporterAccountSection.load() : undefined
}

/** The Supporter section or the Account one, with its code loaded on demand. */
export function LazySupporterAccountSection({ view }: { view: 'looks' | 'account' }) {
  return <SectionLoading><supporterAccountSection.Component view={view} /></SectionLoading>
}
