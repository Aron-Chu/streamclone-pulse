import { usePageLanguage } from '../ui/usePageLanguage.ts'
import type { ReactNode } from 'react'
import { usePageParts } from '../ui/SettingsWorkspace.tsx'
import { MyMomentsPage } from './MyMomentsPage.tsx'
import { SettingsHostShell, type PageKey } from './SettingsHostShell.tsx'
import { LazySupporterAccountSection, loadSection } from './settingsSections.tsx'

/**
 * What the StreamPulse page puts in the shared window (board settings-window,
 * Phase 2), for the store and development entries alike.
 */

/** Only Supporter and Account load their code (one module) on demand. */
export function loadPageSection(key: PageKey): Promise<void> | undefined {
  return key === 'supporter' || key === 'account' ? loadSection(key) : undefined
}

/** The StreamPulse page, as both entries mount it; `developerTools` adds the Developer section. */
export function StreamPulsePage({ developerTools }: { developerTools?: ReactNode }) {
  usePageLanguage()
  return (
    <SettingsHostShell developer={developerTools !== undefined} loadSection={loadPageSection} useParts={usePageParts}>
      {activeSection => pageSection(activeSection, developerTools)}
    </SettingsHostShell>
  )
}

/** A page-only section's content; the window draws its own sections. */
export function pageSection(key: PageKey, developerTools?: ReactNode): ReactNode {
  if (key === 'moments') return <><MyMomentsPage part="moments" /><div data-sw-row="history"><MyMomentsPage part="storage" /></div></>
  if (key === 'supporter') return <LazySupporterAccountSection key="looks" view="looks" />
  if (key === 'account') return <LazySupporterAccountSection key="account" view="account" />
  if (key === 'developer') return developerTools ?? null
  return null
}
