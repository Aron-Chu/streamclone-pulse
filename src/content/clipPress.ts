import '../shared/clipPressContract.ts'
import { createClipPresser } from './clipPressCore.ts'

// content/clip-press.js: the worker injects it when the pointer or focus first
// reaches the bar's Clip button (src/background/injectChunk.ts).
globalThis.__pulseClipPress = createClipPresser(document)
