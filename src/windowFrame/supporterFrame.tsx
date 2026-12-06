import { createRoot } from 'react-dom/client'
import { injectHostStyles } from '../options/hostStyles.ts'
import { getThemePreference } from '../shared/storage.ts'
import { applyAccentTheme } from '../ui/overlayTheme.ts'
import { SETTINGS_WINDOW_CSS } from '../ui/settingsWindow/settingsWindowCss.ts'
import { injectStyles } from '../ui/theme.ts'
// The card's Afterglow paint draws here, as on the StreamPulse page.
import '../content/afterglow.ts'
import { SupporterAlone, SupporterFrame } from './SupporterFramePage.tsx'
import { WINDOW_FRAME_CSS } from './windowFrameCss.ts'

// The panel's shared styles, the StreamPulse page's (the card and Your look), then the window's and the frame's, so ours win on ties.
injectStyles()
injectHostStyles()
const sheet = document.createElement('style')
sheet.textContent = SETTINGS_WINDOW_CSS + WINDOW_FRAME_CSS
document.head.append(sheet)
void getThemePreference().then(applyAccentTheme).catch(() => null)

// Framed in the Settings window over Twitch it is Supporter; opened as its own tab it points to the StreamPulse page.
createRoot(document.getElementById('root')!).render(window.top === window ? <SupporterAlone /> : <SupporterFrame />)
