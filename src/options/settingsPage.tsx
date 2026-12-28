import { usePageLanguage } from '../ui/usePageLanguage.ts'
import type { ReactNode } from 'react'
import { usePulseWallpaper } from '../ui/PulseWallpaper.tsx'
import { usePageParts } from '../ui/SettingsWorkspace.tsx'
import type { PageParts } from '../ui/settingsWindow/sections.tsx'
import { MyMomentsPage } from './MyMomentsPage.tsx'
import { IslandShadeSetting } from './SupporterIslandsField.tsx'
import { SettingsHostShell, type PageKey } from './SettingsHostShell.tsx'
import { LazySupporterAccountSection, loadSection } from './settingsSections.tsx'

/**
 * What the StreamPulse page puts in the shared window (board settings-window,
 * Phase 2), for the store and development entries alike.
 */

/** The page's own rows, with My Moments' storage controls as Privacy & data's history and Panel's Cards row while a wallpaper is saved. */
export function useStreamPulseParts(): PageParts {
  const wallpaper = usePulseWallpaper()
  return usePageParts({ history: <MyMomentsPage part="storage" />, islandShade: wallpaper.key ? <IslandShadeSetting /> : undefined })
}

/** Only Account & sign-in loads its code on demand. */
export function loadPageSection(key: PageKey): Promise<void> | undefined {
  return key === 'supporter' ? loadSection('supporter') : undefined
}

/** The StreamPulse page, as both entries mount it; `developerTools` adds the Developer section. */
export function StreamPulsePage({ developerTools }: { developerTools?: ReactNode }) {
  usePageLanguage()
  return (
    <SettingsHostShell developer={developerTools !== undefined} loadSection={loadPageSection} useParts={useStreamPulseParts}>
      {activeSection => pageSection(activeSection, developerTools)}
    </SettingsHostShell>
  )
}

/** A page-only section's content; the window draws its own sections. */
export function pageSection(key: PageKey, developerTools?: ReactNode): ReactNode {
  if (key === 'moments') return <MyMomentsPage part="moments" />
  if (key === 'supporter') return <LazySupporterAccountSection />
  if (key === 'developer') return developerTools ?? null
  return null
}
