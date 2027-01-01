// The demo's emotes: the site's own sample SVGs, plus ggClap from round 1.
import type {EmoteName} from './moments'
import pulseHype from '../../../../demo/pictures/emotes/pulseHype.svg'
import lolWave from '../../../../demo/pictures/emotes/lolWave.svg'
import wowPop from '../../../../demo/pictures/emotes/wowPop.svg'
import ggClap from './ggClap.svg'
import panelCard from '../../../../demo/pictures/beside-vod-card.webp'

export const EMOTE: Record<EmoteName, string> = {pulseHype, lolWave, wowPop, ggClap}
export {panelCard}
