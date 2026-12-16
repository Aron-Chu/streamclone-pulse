import { createRoot } from 'react-dom/client'
import { injectHostStyles } from '../options/hostStyles.ts'
import { getThemePreference } from '../shared/storage.ts'
import { applyAccentTheme } from '../ui/overlayTheme.ts'
import { SETTINGS_WINDOW_CSS } from '../ui/settingsWindow/settingsWindowCss.ts'
import { injectStyles } from '../ui/theme.ts'
import { InChatAlone, InChatFrame } from './InChatFramePage.tsx'
import { WINDOW_FRAME_CSS } from './windowFrameCss.ts'

// Your line's sample chat: Twitch's own name colours for the two lines around yours, and yours.
const IN_CHAT_CSS = `
.pulse-ic-chat .chat-author__display-name { font-weight: 700; }
.pulse-ic-chat > :nth-child(1) .chat-author__display-name { color: #ff7f50; }
.pulse-ic-chat > :nth-child(2) .chat-author__display-name { color: #9acd32; }
.pulse-ic-chat > :nth-child(3) .chat-author__display-name { color: #bf94ff; }
`

// The panel's shared styles, the StreamPulse page's (Seen in chat's card), then the window's and the frame's, so ours win on ties.
injectStyles()
injectHostStyles()
const sheet = document.createElement('style')
sheet.textContent = SETTINGS_WINDOW_CSS + WINDOW_FRAME_CSS + IN_CHAT_CSS
document.head.append(sheet)
void getThemePreference().then(applyAccentTheme).catch(() => null)

// Framed in the Settings window over Twitch it is In chat; opened as its own tab it points to the StreamPulse page.
createRoot(document.getElementById('root')!).render(window.top === window ? <InChatAlone /> : <InChatFrame />)
