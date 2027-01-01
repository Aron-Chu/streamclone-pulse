import '../shared/chatFramesContract.ts'
import { chatFramesCss } from './chatFramesCss.ts'
import { chatRoomCss } from './chatRoomCss.ts'

/**
 * content/chat-frames.js: the stylesheet of the chat frames, Chants, the
 * preview and the FX picker, apart from content/chat-effects.js so that file
 * stays small (vite.chatFrames.config.ts). It only leaves the text for the
 * effects script, which runs right after it and puts it on the page.
 */
globalThis.__pulseChatFrames = chatFramesCss() + chatRoomCss()
