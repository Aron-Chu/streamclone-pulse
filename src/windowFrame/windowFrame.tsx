import { FeedbackForm } from './FeedbackForm.tsx'
import { feedbackArea } from '../shared/feedback.ts'
import { createRoot } from 'react-dom/client'
import { getThemePreference } from '../shared/storage.ts'
import { applyAccentTheme } from '../ui/overlayTheme.ts'
import { SETTINGS_WINDOW_CSS } from '../ui/settingsWindow/settingsWindowCss.ts'
import { injectStyles } from '../ui/theme.ts'
import { FramedAlone, FramedMoments } from './FramedMoments.tsx'
import { frameView } from './frameProtocol.ts'
import { WINDOW_FRAME_CSS } from './windowFrameCss.ts'

// The panel's shared styles first, then the window's and this page's, so ours win on ties.
injectStyles()
const sheet = document.createElement('style')
sheet.textContent = SETTINGS_WINDOW_CSS + WINDOW_FRAME_CSS
document.head.append(sheet)
void getThemePreference().then(applyAccentTheme).catch(() => null)

const area = new URLSearchParams(location.search).get('feedback')
if (feedbackArea(area)) document.title = 'Send feedback · StreamPulse'
createRoot(document.getElementById('root')!).render(feedbackArea(area)
  ? <FeedbackForm initial={area} />
  : window.top === window ? <FramedAlone /> : <FramedMoments view={frameView(location.hash)} />)
