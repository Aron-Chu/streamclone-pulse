import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jumpToStreamList, RING_MS, STREAM_COLUMN_ID } from '../src/routes/analytics/broadcastListJump'

const LIST = `<a href="/analytics/xqc/9" data-stream-row-id="9">Dec 9</a><a href="/analytics/xqc/8" data-stream-row-id="8" aria-current="page">Dec 8</a>`

beforeEach(() => {
  vi.useFakeTimers()
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('All broadcasts jumps to the page’s own list (call 5A)', () => {
  it('rings this stream’s row for a moment and moves focus there', () => {
    document.body.innerHTML = `<aside id="${STREAM_COLUMN_ID}">${LIST}</aside>`
    expect(jumpToStreamList(document, { motion: true, onMiss: () => { throw new Error('missed') } })).toBe(true)
    const row = document.querySelector<HTMLElement>('[data-stream-row-id="8"]')!
    expect(row.hasAttribute('data-return-ring')).toBe(true)
    expect(document.activeElement).toBe(row)
    vi.advanceTimersByTime(RING_MS)
    expect(row.hasAttribute('data-return-ring')).toBe(false)
  })

  it('finds today’s rows too, by their class (Session v2 off)', () => {
    document.body.innerHTML = `<aside id="${STREAM_COLUMN_ID}"><a class="sc-stream-row" href="/analytics/xqc/9">Dec 9</a><a class="sc-stream-row" href="/analytics/xqc/8" aria-current="page">Dec 8</a></aside>`
    jumpToStreamList(document, { motion: false, onMiss: () => {} })
    expect(document.querySelector('[aria-current="page"]')!.hasAttribute('data-return-ring')).toBe(true)
  })

  it('shows the list again when Hide streams hid it, then lands on the row', () => {
    document.body.innerHTML = `<button type="button" aria-controls="${STREAM_COLUMN_ID}" aria-expanded="false">Show streams</button>`
    const show = document.querySelector('button')!
    show.addEventListener('click', () => show.insertAdjacentHTML('afterend', `<aside id="${STREAM_COLUMN_ID}">${LIST}</aside>`))
    expect(jumpToStreamList(document, { motion: false, onMiss: () => { throw new Error('missed') } })).toBe(true)
    vi.advanceTimersByTime(50)
    expect(document.querySelector('[data-stream-row-id="8"]')!.hasAttribute('data-return-ring')).toBe(true)
  })

  it('opens a closed Streams fold (chart focus)', () => {
    document.body.innerHTML = `<details id="${STREAM_COLUMN_ID}"><summary>Streams</summary>${LIST}</details>`
    jumpToStreamList(document, { motion: false, onMiss: () => {} })
    expect(document.querySelector('details')!.open).toBe(true)
    expect(document.querySelector('[data-stream-row-id="8"]')!.hasAttribute('data-return-ring')).toBe(true)
  })

  it('lands on the list itself while its rows are still loading', () => {
    document.body.innerHTML = `<aside id="${STREAM_COLUMN_ID}"></aside>`
    const onMiss = vi.fn()
    jumpToStreamList(document, { motion: false, onMiss })
    vi.advanceTimersByTime(1000)
    expect(onMiss).not.toHaveBeenCalled()
    const col = document.getElementById(STREAM_COLUMN_ID)!
    expect(col.hasAttribute('data-return-ring')).toBe(true)
    expect(col.getAttribute('tabindex')).toBe('-1')
  })

  it('leaves the link to open its address when the page has no list to show', () => {
    document.body.innerHTML = '<main></main>'
    expect(jumpToStreamList(document, { motion: false, onMiss: () => {} })).toBe(false)
  })
})
