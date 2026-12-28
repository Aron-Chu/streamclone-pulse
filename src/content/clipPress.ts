import '../shared/clipPressContract.ts'
import { createClipPresser } from './clipPressCore.ts'

// Only vodClip.ts injects this, after matching the new replay tab.
globalThis.__pulseClipPress = createClipPresser(document)
