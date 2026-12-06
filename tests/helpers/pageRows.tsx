import { usePageParts } from '../../src/ui/SettingsWorkspace.tsx'
import { SectionBody } from '../../src/ui/settingsWindow/sections.tsx'
import type { SectionId } from '../../src/ui/settingsWindow/settingsIndex.ts'
import { usePulsePreferences } from '../../src/ui/usePulsePreferences.ts'

/**
 * Sections of the StreamPulse page's window with the page's own rows in place
 * of the ↗ rows, without the page around them (no shell, no My Moments).
 */
export function PageRows({ sections }: { sections: readonly SectionId[] }) {
  const preferences = usePulsePreferences()
  const parts = usePageParts()
  return <>{sections.map(section => (
    <section key={section} data-page-rows={section}>
      <SectionBody section={section} preferences={preferences} openOnPage={() => {}} opening={false} parts={parts} />
    </section>
  ))}</>
}

/** The switch the user hears by this name: a switch row is named by its label alone. */
export function switchNamed(scope: ParentNode, name: string): HTMLInputElement {
  const found = [...scope.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    .filter(input => input.ownerDocument.getElementById(input.getAttribute('aria-labelledby') ?? '')?.textContent === name)
  if (found.length !== 1) throw new Error(`${found.length} switches named ${name}`)
  return found[0]!
}

/** A switch's description: its hint. */
export function described(input: HTMLElement): string | null | undefined {
  return input.ownerDocument.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent
}
