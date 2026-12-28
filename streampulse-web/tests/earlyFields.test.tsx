import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { keepEarlyFields } from '../src/lib/earlySearch'
import { TimestampLinkBuilder } from '../src/routes/public/TimestampLinkBuilder'

const LINK = 'https://www.twitch.tv/videos/2806037629'
/** The prerendered tool as a reader left it, then replaced the way the app replaces it. */
function startUp({ link = '', time = '', focus }: { link?: string; time?: string; focus?: 'vod-link' | 'vod-time' }) {
  const root = document.createElement('div')
  root.innerHTML = '<form><input id="vod-link" type="text"><input id="vod-time" type="text"></form>'
  document.body.append(root)
  root.querySelector<HTMLInputElement>('#vod-link')!.value = link
  root.querySelector<HTMLInputElement>('#vod-time')!.value = time
  if (focus) root.querySelector<HTMLInputElement>(`#${focus}`)!.focus()
  keepEarlyFields(root)
  root.remove()
}
const field = (id: string) => document.getElementById(id) as HTMLInputElement
afterEach(() => { cleanup(); document.body.replaceChildren(); keepEarlyFields(document.body) })

describe('a link pasted into the timestamp tool while the page starts up', () => {
  it('keeps the link, the time and the cursor’s field', () => {
    startUp({ link: LINK, time: '1:02:03', focus: 'vod-time' })
    render(<TimestampLinkBuilder feedback={false} />)
    expect(field('vod-link').value).toBe(LINK)
    expect(field('vod-time').value).toBe('1:02:03')
    expect(document.activeElement).toBe(field('vod-time'))
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it('leaves an untouched tool empty and takes no focus', () => {
    startUp({})
    render(<TimestampLinkBuilder feedback={false} />)
    expect(field('vod-link').value).toBe('')
    expect(document.activeElement).toBe(document.body)
  })
  it('gives the words to the first tool only, never to one opened later', () => {
    startUp({ link: LINK })
    render(<TimestampLinkBuilder feedback={false} />).unmount()
    render(<TimestampLinkBuilder feedback={false} />)
    expect(field('vod-link').value).toBe('')
  })
  it('keeps a selection and the end of it that moves', () => {
    const root = document.body.appendChild(document.createElement('div'))
    root.innerHTML = '<form><input id="vod-link" type="text"></form>'
    const early = root.querySelector('input')!
    early.value = LINK
    early.focus()
    early.setSelectionRange(5, 12, 'backward')
    keepEarlyFields(root)
    root.remove()
    render(<TimestampLinkBuilder feedback={false} />)
    const link = field('vod-link')
    expect([link.selectionStart, link.selectionEnd, link.selectionDirection]).toEqual([5, 12, 'backward'])
  })
})
