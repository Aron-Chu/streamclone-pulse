import type {MomentId} from './moments'

export interface ClipFiles { webm: string | null; mp4: string | null }

export interface MomentMedia {
  /** Stream second of the clip's first frame (the moment minus CLIP_BEFORE); null when there is no clip. */
  clipStart: number | null
  duration: number | null
  /** A tiny blurred stand-in, inline. */
  lqip: string
  /** 640 and 1280 wide posters: the moment itself. */
  poster: readonly [string, string]
  clip: {'640': ClipFiles; '1280': ClipFiles} | null
}

export interface Media {
  /** "clips": the moments agent's manifest was found at build time. "stills": posters only (the round-1 stills). */
  mode: 'clips' | 'stills'
  fps: number
  moments: Record<MomentId, MomentMedia>
}
