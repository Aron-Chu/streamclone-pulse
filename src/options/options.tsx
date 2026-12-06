import { createRoot } from 'react-dom/client'
import { getThemePreference } from '../shared/storage.ts'
import { applyAccentTheme } from '../ui/overlayTheme.ts'
import { injectStyles } from '../ui/theme.ts'
import { DeveloperTools } from './DeveloperTools.tsx'
import { injectHostStyles } from './hostStyles.ts'
// Settings pages draw Afterglow themselves; only a Twitch tab asks the worker for it.
import '../content/afterglow.ts'
import { initialSection } from './SettingsHostShell.tsx'
import { loadPageSection, StreamPulsePage } from './settingsPage.tsx'

// Shared control styles first, then the page shell so host rules win on ties.
injectStyles()
injectHostStyles()
void getThemePreference().then(applyAccentTheme)

// A section whose code loads on demand starts loading first when the page opens on it.
const opening = loadPageSection(initialSection(true))

const root = createRoot(document.getElementById('root')!)
function render(): void {
  root.render(<StreamPulsePage developerTools={<DeveloperTools />} />)
}
// The first paint is whole: it waits for that section's code.
if (opening) void opening.then(render)
else render()
