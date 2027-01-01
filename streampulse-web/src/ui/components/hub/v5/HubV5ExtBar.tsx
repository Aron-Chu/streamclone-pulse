/**
 * The extension in one slim bar under the Hub's search: a picture, what it does, and one install button for the
 * visitor's own browser. A phone can't install it, so there the button goes to the demo further down (#extension,
 * HubV5Promo).
 */
import { forwardRef } from 'react'
import catOpener from '../../../../demo/pictures/cat-opener.webp'
import { InstallCta } from '../../InstallCta'

export const HubV5ExtBar = forwardRef<HTMLDivElement>(function HubV5ExtBar(_props, ref) {
  return (
    <div className="hwl-ext" ref={ref}>
      <img className="hwl-ext-pic" src={catOpener} alt="" width={320} height={180} decoding="async" />
      <div className="hwl-ext-tx">
        <p className="hwl-ext-h">See chat’s big moments on Twitch</p>
        <p className="hwl-ext-p">The Pulse tab sits beside Twitch chat. Pick a spike and it jumps you to just before it happened.</p>
      </div>
      <InstallCta className="hwl-white" label="short" icon="mark" data-cta="chrome-install-hub-hero" />
      <a className="hwl-white hwl-ext-more" href="#extension">See how it works</a>
    </div>
  )
})
