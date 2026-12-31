import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playRecapHere } from '../src/ui/recapShowPlayer'

let wide = true
let stop = () => {}
function page() {
  document.body.innerHTML = `<div id="host"><header data-recap-stage>
    <a id="top" href="https://www.twitch.tv/videos/456?t=95s" data-recap-play="0:01:40">Play it here</a>
    <a id="twitch" href="https://www.twitch.tv/videos/456?t=95s">Open on Twitch</a></header>
    <a id="next" href="https://www.twitch.tv/videos/456?t=195s" data-recap-play="0:03:20"><span>play</span></a>
    <a id="odd" href="https://evil.example/videos/x?t=1s" data-recap-play="0:00:01">odd</a></div>`
  stop = playRecapHere(document.getElementById('host')!)
}
const click = (selector: string, init: MouseEventInit = {}) => {
  document.querySelector(selector)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
}
const frames = () => [...document.querySelectorAll('iframe')]

beforeEach(() => {
  wide = true
  vi.stubGlobal('matchMedia', () => ({ matches: wide }))
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { stop(); document.body.innerHTML = ''; vi.unstubAllGlobals() })

describe('a recap plays its replay in place', () => {
  it('asks Twitch for nothing until play, then plays from that moment, one player at a time', () => {
    page()
    expect(frames()).toHaveLength(0)
    click('#top')
    expect(frames()).toHaveLength(1)
    const url = new URL(frames()[0].src)
    expect(url.origin).toBe('https://player.twitch.tv')
    expect(Object.fromEntries(url.searchParams)).toEqual({ video: 'v456', time: '95s', parent: window.location.hostname, autoplay: 'true' })
    expect(document.querySelector('[data-recap-stage]')!.hasAttribute('data-playing')).toBe(true)
    expect(document.body.textContent).toContain('Playing from 0:01:40')
    click('#next span')
    expect(frames()).toHaveLength(1)
    expect(new URL(frames()[0].src).searchParams.get('time')).toBe('195s')
  })

  it('moves focus to Close, and back to the link that opened it', () => {
    page()
    click('#next span')
    expect(document.activeElement?.textContent).toBe('Close')
    ;(document.activeElement as HTMLButtonElement).click()
    expect(frames()).toHaveLength(0)
    expect(document.activeElement?.id).toBe('next')
    expect(document.querySelector('[data-playing]')).toBeNull()
  })

  it('leaves the link to open Twitch without room for the player, on a modified click, and for any other link', () => {
    page()
    click('#top', { ctrlKey: true })
    click('#twitch')
    click('#odd')
    wide = false
    click('#top')
    expect(frames()).toHaveLength(0)
  })

  it('takes the player away with the page', () => {
    page()
    click('#top')
    stop()
    expect(frames()).toHaveLength(0)
    click('#top')
    expect(frames()).toHaveLength(0)
  })
})
