// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MomentFramesApi, MomentPictureAt } from '../src/shared/momentFramesContract.ts'
import type { VodPictures } from '../src/shared/vodPictures.ts'
import type { VodFrame } from '../src/background/vodFrameInject.ts'

type StorageListener = (changes: Record<string, { newValue?: unknown }>, area: string) => void

let api: MomentFramesApi
let remoteUrl: (at: MomentPictureAt | undefined, t: number) => string | null
const storageListeners: StorageListener[] = []
/** The frames script's listeners for the worker's messages (MOMENT_PICTURE_WANTS). */
const messageListeners: Array<(message: unknown) => void> = []
/** Every <img> the renderer made; a picture loads detached until it is ready. */
let images: HTMLImageElement[] = []
/** What the worker answers for each VOD the frames script asks about. */
const vodReplies = new Map<string, VodPictures | null>()
/** What the worker answers for an exact frame of each VOD. */
const frameReplies = new Map<string, VodFrame | { error: string }>()
const sendMessage = vi.fn(async (message: { action?: string; vodId?: string }) =>
  message.action === 'vod' ? { type: 'MOMENT_PICTURE', vod: vodReplies.get(message.vodId!) ?? null }
  : message.action === 'vodFrame' ? { type: 'MOMENT_PICTURE', frame: frameReplies.get(message.vodId!) ?? null }
  : {})
/** Object URLs of exact frames, made and released. */
let made = 0
const revokeObjectURL = vi.fn()

const AT: MomentPictureAt = { api: 'https://api.streampulse.stream/', key: '319006602597', login: 'forsen', vodId: '2905053845' }
const PICTURE = 'https://api.streampulse.stream/v1/analytics/moments/picture?stream=319006602597&t=3049&login=forsen&vod=2905053845'
const THUMB = { kind: 'thumb', from: 3019, to: 3109, peak: 3049 } as const
const CARD = { ...THUMB, kind: 'card' } as const
const SHEET = (n: number) => `https://d2nvs31859zcd8.cloudfront.net/abc/storyboards/2905053845-high-${n}.jpg`
const ART = 'https://static-cdn.jtvnw.net/ttv-boxart/33214-144x192.jpg'
const EMOTE = 'https://cdn.7tv.app/emote/01F6MQ33FG000FFJ97ZB8MWV52/2x.webp'

beforeAll(async () => {
  vi.stubGlobal('chrome', {
    storage: { onChanged: { addListener: (listener: StorageListener) => storageListeners.push(listener) } },
    runtime: { onMessage: { addListener: (listener: (message: unknown) => void) => messageListeners.push(listener) }, sendMessage },
  })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  Object.assign(URL, { createObjectURL: () => `blob:pulse-frame-${++made}`, revokeObjectURL })
  const create = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, options?: ElementCreationOptions) => {
    const node = create(tag, options)
    if (node instanceof HTMLImageElement) images.push(node)
    return node
  }) as typeof document.createElement)
  ;({ remoteUrl } = await import('../src/content/momentFrames.ts'))
  api = (globalThis as { __pulseMomentFrames?: MomentFramesApi }).__pulseMomentFrames!
})

beforeEach(() => {
  images = []
})

/** Lets the renderer's lookups (the worker, then each picture) run. */
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

/** The picture the renderer is loading for `url`, if it asked for one. */
function requested(url = PICTURE): HTMLImageElement | undefined {
  return images.filter(image => image.getAttribute('src') === url).at(-1)
}

async function load(url = PICTURE, event: 'load' | 'error' = 'load'): Promise<void> {
  await settle()
  requested(url)!.dispatchEvent(new Event(event))
  await settle()
}

/** A card and its subscribed row each load their own image of a shared frame. */
async function loadAll(url: string): Promise<void> {
  await settle()
  const pending = images.filter(image => image.getAttribute('src') === url)
  expect(pending.length).toBeGreaterThan(0)
  for (const image of pending) image.dispatchEvent(new Event('load'))
  await settle()
}

function thumbHost(): { host: HTMLElement; list: HTMLElement } {
  const list = document.createElement('div')
  list.setAttribute('data-pmf-list', '')
  const row = document.createElement('button')
  const host = document.createElement('span')
  host.className = 'pmf-thumb'
  row.append(host)
  list.append(row)
  document.body.append(list)
  return { host, list }
}

function cardHost(): HTMLElement {
  const host = document.createElement('div')
  host.className = 'pmf-stage'
  document.body.append(host)
  return host
}

function setPictures(on: boolean) {
  for (const listener of storageListeners) listener({ momentPicturesEnabled: { newValue: on } }, 'sync')
}

/** Server pictures for moments this tab holds no frames of (stream-preview board, option A). */
describe('Moment pictures from the backend', () => {
  it('asks for the stream second, with the login and VOD hint when known', () => {
    expect(remoteUrl(AT, 3049.4)).toBe(PICTURE)
    expect(remoteUrl({ api: 'https://api.streampulse.stream', key: '319006602597' }, -5))
      .toBe('https://api.streampulse.stream/v1/analytics/moments/picture?stream=319006602597&t=0')
  })

  it('asks nothing without a backend or a stream id', () => {
    expect(remoteUrl(undefined, 10)).toBeNull()
    expect(remoteUrl({ key: '319006602597' }, 10)).toBeNull()
    expect(remoteUrl({ api: 'https://api.streampulse.stream', key: null, vodId: '2905053845' }, 10)).toBeNull()
  })

  it('keeps the old empty thumbnail until the picture loads, then shows it', async () => {
    const { host, list } = thumbHost()
    const unmount = api.mount(host, THUMB, AT)
    await settle()
    const image = requested()!
    expect(image.referrerPolicy).toBe('no-referrer')
    expect(host.querySelector('img')).toBeNull()
    expect(host.hasAttribute('data-has')).toBe(false)
    expect(list.hasAttribute('data-pmf-pictures')).toBe(false)

    await load()
    expect(host.querySelector('img')).toBe(image)
    expect(host.hasAttribute('data-has')).toBe(true)
    expect(host.title).toBe('')
    expect(list.hasAttribute('data-pmf-pictures')).toBe(true)
    unmount()
  })

  it('never shows a picture that fails, so the view never opens and collapses', async () => {
    const { host, list } = thumbHost()
    const unmount = api.mount(host, THUMB, AT)
    await load(PICTURE, 'error')
    expect(host.querySelector('img')).toBeNull()
    expect(host.hasAttribute('data-has')).toBe(false)
    expect(host.title).toMatch(/^No picture/)
    expect(list.hasAttribute('data-pmf-pictures')).toBe(false)
    unmount()

    // A list where no moment has art or an emote opens its cards without a picture's place.
    const bare = cardHost()
    const unmountBare = api.mount(bare, CARD, AT)
    await load(PICTURE, 'error')
    expect(bare.childElementCount).toBe(0)
    expect(bare.hasAttribute('data-top')).toBe(false)
    unmountBare()

    // Where the others have one, a card keeps the place with a plain stand-in, before and after the failure.
    const card = cardHost()
    const unmountCard = api.mount(card, { ...CARD, hold: true }, AT)
    const place = card.querySelector('.pmf-pic')
    expect(place).not.toBeNull()
    expect(card.hasAttribute('data-top')).toBe(true)
    await load(PICTURE, 'error')
    expect(card.querySelector('.pmf-pic')).toBe(place)
    expect(card.hasAttribute('data-top')).toBe(true)
    expect(card.querySelector('img')).toBeNull()
    expect(card.textContent).toBe('No picture yet')
    unmountCard()
    expect(card.childElementCount).toBe(0)
  })

  it('shows a loaded picture as the card top, and a mount that names no stream reuses the last one', async () => {
    const card = cardHost()
    const unmountCard = api.mount(card, CARD, AT)
    expect(card.querySelector('.pmf-pic')).toBeNull()
    await load()
    const figure = card.querySelector('.pmf-pic')!
    expect(figure.getAttribute('role')).toBe('img')
    expect(figure.getAttribute('aria-label')).toBe('Picture at 0:50:49: Twitch preview')
    expect(figure.querySelector('img')!.getAttribute('src')).toBe(PICTURE)
    // A plain <img> would send whatever cookie the browser holds for the API's host.
    expect(figure.querySelector('img')!.crossOrigin).toBe('anonymous')
    expect(figure.querySelector('.pmf-chip')!.textContent).toBe('Twitch preview')
    expect(card.hasAttribute('data-top')).toBe(true)

    const recap = document.createElement('div')
    document.body.append(recap)
    const unmountRecap = api.mount(recap, { kind: 'card', from: 590, to: 650, peak: 600 })
    await settle()
    expect(images.at(-1)!.getAttribute('src')).toContain('stream=319006602597&t=600&')
    unmountRecap()
    unmountCard()
    expect(card.childElementCount).toBe(0)
    expect(card.hasAttribute('data-top')).toBe(false)
  })

  it('asks nothing from the backend without a stream id', async () => {
    const { host } = thumbHost()
    const unmount = api.mount(host, { kind: 'thumb', from: 0, to: 60, peak: 30 }, { api: 'https://api.streampulse.stream', key: null })
    await settle()
    expect(images.some(image => image.getAttribute('src')?.includes('/moments/picture'))).toBe(false)
    expect(host.hasAttribute('data-has')).toBe(false)
    unmount()
  })

  it('takes the picture down when Moment pictures is turned off, asks nothing while off, and puts it back when turned on', async () => {
    const { host } = thumbHost()
    const unmount = api.mount(host, THUMB, AT)
    await load()
    expect(host.querySelector('img')).not.toBeNull()
    setPictures(false)
    expect(host.querySelector('img')).toBeNull()
    expect(host.hasAttribute('data-has')).toBe(false)

    const { host: offHost } = thumbHost()
    const before = images.length
    const unmountOff = api.mount(offHost, THUMB, AT)
    await settle()
    expect(images.slice(before).some(image => image.getAttribute('src') === PICTURE)).toBe(false)

    setPictures(true)
    expect(host.querySelector('img')!.getAttribute('src')).toBe(PICTURE)
    expect(offHost.querySelector('img')).toBeNull()
    await load()
    expect(offHost.querySelector('img')!.getAttribute('src')).toBe(PICTURE)
    unmountOff()
    unmount()
  })
})

/** Twitch's own pictures of the VOD, and the card's stand-ins (card board, picks 1, 2 and 5). */
describe('Moment pictures from Twitch, and the card stand-ins', () => {
  const VOD_AT: MomentPictureAt = { ...AT, vodId: '2905053846', vodOriginDeltaSeconds: 0 }

  it("shows the VOD's scrub tile of the moment before asking the backend, asking Twitch once per VOD", async () => {
    vodReplies.set('2905053846', { sheets: [1, 2, 3, 4].map(SHEET), cols: 5, rows: 10, count: 200, interval: 30 })
    const card = cardHost()
    const unmountCard = api.mount(card, CARD, VOD_AT)
    const { host } = thumbHost()
    const unmountThumb = api.mount(host, THUMB, VOD_AT)
    // Second 3049 is tile 102: the third sheet, third column of its first row.
    await settle()
    for (const image of images.filter(image => image.getAttribute('src') === SHEET(3))) image.dispatchEvent(new Event('load'))
    await settle()
    expect(sendMessage.mock.calls.filter(([message]) => message.vodId === '2905053846' && message.action === 'vod')).toEqual([
      [{ type: 'MOMENT_PICTURE', action: 'vod', vodId: '2905053846' }],
    ])
    const sheet = card.querySelector<HTMLImageElement>('.pmf-tile img')!
    expect(sheet.getAttribute('src')).toBe(SHEET(3))
    expect(sheet.style.width).toBe('500%')
    expect(sheet.style.height).toBe('1000%')
    expect(sheet.style.transform).toBe('translate(-40%, 0%)')
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('Twitch VOD preview')
    expect(card.hasAttribute('data-top')).toBe(true)
    expect(host.querySelector('.pmf-tile img')).not.toBeNull()
    expect(host.hasAttribute('data-has')).toBe(true)
    expect(requested(remoteUrl(VOD_AT, 3049)!)).toBeUndefined()
    unmountThumb()
    unmountCard()
  })

  it('reads VOD seconds from stream seconds by where the VOD starts', async () => {
    vodReplies.set('2905053847', { sheets: [1, 2, 3, 4].map(SHEET), cols: 5, rows: 10, count: 200, interval: 30 })
    const card = cardHost()
    // Stream second 3049 is VOD second 1549: tile 52, the second sheet's third tile.
    const unmount = api.mount(card, CARD, { ...AT, vodId: '2905053847', vodOriginDeltaSeconds: 1500 })
    await load(SHEET(2))
    const sheet = card.querySelector<HTMLImageElement>('.pmf-tile img')!
    expect(sheet.getAttribute('src')).toBe(SHEET(2))
    expect(sheet.style.transform).toBe('translate(-40%, 0%)')
    unmount()
  })

  it('opens a card on its stand-in at once, at its full height, and puts the VOD tile in its place once found', async () => {
    vodReplies.set('2905053848', { sheets: [1, 2, 3, 4].map(SHEET), cols: 5, rows: 10, count: 200, interval: 30 })
    const card = cardHost()
    const unmount = api.mount(card, { ...CARD, art: ART, emote: EMOTE }, { ...AT, vodId: '2905053848' })
    expect(card.hasAttribute('data-top')).toBe(true)
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('No picture yet · game art')
    await load(SHEET(3))
    expect(card.hasAttribute('data-top')).toBe(true)
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('Twitch VOD preview')
    expect(card.querySelector('.pmf-art')).toBeNull()
    unmount()
  })

  it('says so on the stand-in while Twitch is still recording the VOD, and asks again two minutes later', async () => {
    const id = '2905053849'
    const at: MomentPictureAt = { api: 'https://api.streampulse.stream', key: null, vodId: id, vodOriginDeltaSeconds: 0 }
    const asked = () => sendMessage.mock.calls.filter(([message]) => message.vodId === id && message.action === 'vod').length
    const chip = (card: HTMLElement) => card.querySelector('.pmf-chip')!.textContent
    vodReplies.set(id, { sheets: [], cols: 0, rows: 0, count: 0, interval: 0, recording: true })
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const card = cardHost()
      const unmount = api.mount(card, { ...CARD, emote: EMOTE }, at)
      // Until Twitch answers, the card can't tell.
      expect(chip(card)).toBe('No picture yet · chat’s top emote')
      await load(EMOTE)
      expect(chip(card)).toBe('VOD still recording · chat’s top emote')
      expect(card.querySelector('.pmf-pic')!.getAttribute('aria-label')).toContain(': VOD still recording · chat’s top emote')
      unmount()

      // The next card knows at once, and Twitch isn't asked again yet.
      const again = api.mount(card, { ...CARD, emote: EMOTE }, at)
      expect(chip(card)).toBe('VOD still recording · chat’s top emote')
      await load(EMOTE)
      expect(asked()).toBe(1)
      again()

      // The stream has ended: two minutes on, Twitch is asked again and the card shows the VOD tile.
      vodReplies.set(id, { sheets: [1, 2, 3, 4].map(SHEET), cols: 5, rows: 10, count: 200, interval: 30 })
      vi.setSystemTime(Date.now() + 2 * 60_000 + 1)
      const ended = api.mount(card, { ...CARD, emote: EMOTE }, at)
      await load(SHEET(3))
      expect(asked()).toBe(2)
      expect(chip(card)).toBe('Twitch VOD preview')
      ended()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says so as soon as Twitch answers, while the exact frame is still being read', async () => {
    const id = '2905053869'
    vodReplies.set(id, { sheets: [], cols: 0, rows: 0, count: 0, interval: 0, recording: true })
    const reply = sendMessage.getMockImplementation()!
    let land: (frame: Awaited<ReturnType<typeof reply>>) => void = () => undefined
    const frame = new Promise<Awaited<ReturnType<typeof reply>>>(resolve => { land = resolve })
    sendMessage.mockImplementation(async message => (message.action === 'vodFrame' ? frame : reply(message)))
    try {
      const card = cardHost()
      const unmount = api.mount(card, { ...CARD, emote: EMOTE }, { ...AT, vodId: id })
      await vi.waitFor(() => expect(card.querySelector('.pmf-chip')!.textContent).toBe('VOD still recording · chat’s top emote'))
      land({ type: 'MOMENT_PICTURE', frame: null })
      unmount()
    } finally {
      sendMessage.mockImplementation(reply)
    }
  })

  it('opens a card with no picture on blurred box art, else on the emote, and a row never on the art', async () => {
    const noStream: MomentPictureAt = { api: 'https://api.streampulse.stream', key: null }
    const card = cardHost()
    const unmountArt = api.mount(card, { ...CARD, art: ART, emote: EMOTE }, noStream)
    await load(ART)
    expect(card.querySelector<HTMLElement>('.pmf-art')!.style.backgroundImage).toContain(ART)
    expect(card.querySelector<HTMLElement>('.pmf-box')!.style.backgroundImage).toContain(ART)
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('No picture yet · game art')
    expect(card.hasAttribute('data-top')).toBe(true)
    unmountArt()

    const unmountEmote = api.mount(card, { ...CARD, art: ART, emote: EMOTE }, noStream)
    await load(ART, 'error')
    await load(EMOTE)
    expect(card.querySelector('img.pmf-big')!.getAttribute('src')).toBe(EMOTE)
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('No picture yet · chat’s top emote')
    unmountEmote()

    // Neither loads: a plain stand-in keeps the place, so the card is as tall as
    // the others and never collapses under the pointer.
    const unmountNone = api.mount(card, { ...CARD, art: ART, emote: EMOTE }, noStream)
    expect(card.hasAttribute('data-top')).toBe(true)
    await load(ART, 'error')
    await load(EMOTE, 'error')
    expect(card.hasAttribute('data-top')).toBe(true)
    expect(card.childElementCount).toBe(1)
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('No picture yet')
    expect(card.querySelector('img, .pmf-art, .pmf-box')).toBeNull()
    expect(card.querySelector('.pmf-pic')!.getAttribute('aria-label')).toContain(': No picture yet')
    unmountNone()

    const { host } = thumbHost()
    const before = images.length
    const unmountThumb = api.mount(host, { ...THUMB, art: ART, emote: EMOTE }, noStream)
    await settle()
    expect(images.slice(before).some(image => image.getAttribute('src') === ART)).toBe(false)
    expect(host.hasAttribute('data-has')).toBe(false)
    unmountThumb()
  })

  it('fills a row with its moment’s emote only once every picture failed, and says it is not a picture', async () => {
    const { host, list } = thumbHost()
    const unmount = api.mount(host, { ...THUMB, emote: EMOTE }, AT)
    await settle()
    expect(requested(EMOTE)).toBeUndefined()
    await load(PICTURE, 'error')
    expect(host.querySelector('img')).toBeNull()
    await load(EMOTE)
    expect(host.querySelector('img.pmf-big')!.getAttribute('src')).toBe(EMOTE)
    expect(host.hasAttribute('data-emote')).toBe(true)
    expect(host.hasAttribute('data-has')).toBe(false)
    expect(host.title).toMatch(/^No picture/)
    expect(list.hasAttribute('data-pmf-pictures')).toBe(false)
    // Pictures off takes it down too; the row's small emote is back.
    setPictures(false)
    expect(host.querySelector('img')).toBeNull()
    expect(host.hasAttribute('data-emote')).toBe(false)
    setPictures(true)
    unmount()

    const { host: pictured } = thumbHost()
    const unmountPictured = api.mount(pictured, { ...THUMB, emote: EMOTE }, AT)
    await load()
    expect(pictured.hasAttribute('data-has')).toBe(true)
    expect(pictured.hasAttribute('data-emote')).toBe(false)
    unmountPictured()
  })
})

/** Exact frames from the VOD's own video, read in this tab (src/background/vodFrameInject.ts). */
describe('Exact VOD frames', () => {
  const FRAME = { image: 'data:image/jpeg;base64,/9j/2Q==', width: 640, height: 360, at: 1549 }
  const frameAsks = (id: string) => sendMessage.mock.calls.filter(([message]) => message.vodId === id && message.action === 'vodFrame')

  it('fills an already empty ordinary row when its card reads the exact frame, without another frame request', async () => {
    const id = '2905053870'
    const at: MomentPictureAt = { key: null, vodId: id, vodOriginDeltaSeconds: 1500 }
    vodReplies.set(id, { sheets: [], cols: 0, rows: 0, count: 0, interval: 0, recording: true })
    frameReplies.set(id, FRAME)
    const { host, list } = thumbHost()
    const { host: otherSecond } = thumbHost()
    const unmountRow = api.mount(host, THUMB, at)
    const unmountOther = api.mount(otherSecond, { ...THUMB, peak: THUMB.peak + 60 }, at)
    await settle()
    expect(host.hasAttribute('data-has')).toBe(false)
    expect(frameAsks(id)).toHaveLength(0)

    const card = cardHost()
    const unmountCard = api.mount(card, CARD, at)
    await settle()
    const url = `blob:pulse-frame-${made}`
    for (const image of images.filter(image => image.getAttribute('src') === url)) image.dispatchEvent(new Event('load'))
    await settle()
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('Twitch VOD frame')
    expect(host.querySelector('img')?.getAttribute('src')).toBe(url)
    expect(host.hasAttribute('data-has')).toBe(true)
    expect(list.hasAttribute('data-pmf-pictures')).toBe(true)
    expect(otherSecond.hasAttribute('data-has')).toBe(false)
    expect(frameAsks(id)).toEqual([[{ type: 'MOMENT_PICTURE', action: 'vodFrame', vodId: id, seconds: 1549, height: 360 }]])

    const { host: later } = thumbHost()
    const unmountLater = api.mount(later, THUMB, at)
    await load(url)
    expect(later.querySelector('img')?.getAttribute('src')).toBe(url)
    expect(frameAsks(id)).toHaveLength(1)
    unmountLater()
    unmountCard()
    unmountOther()
    unmountRow()
  })

  it('recovers the same ordinary row through its VOD tile after pictures are turned off and on', async () => {
    const id = '2905053874'
    const at: MomentPictureAt = { key: null, vodId: id }
    const sheet = (n: number) => SHEET(n).replace('2905053845', id)
    vodReplies.set(id, { sheets: [1, 2, 3, 4].map(sheet), cols: 5, rows: 10, count: 200, interval: 30 })
    frameReplies.set(id, FRAME)
    const card = cardHost()
    const unmountCard = api.mount(card, CARD, at)
    const exactUrl = `blob:pulse-frame-${made + 1}`
    await loadAll(exactUrl)
    unmountCard()

    const video = document.createElement('video')
    Object.defineProperties(video, {
      paused: { value: false }, seeking: { value: false }, readyState: { value: 2 },
      videoWidth: { value: 640 }, videoHeight: { value: 360 },
    })
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D)
    const blob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['local frame'], { type: 'image/jpeg' })))
    const visibility = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    let stop: () => void = () => undefined
    let unmountRow: () => void = () => undefined
    const { host, list } = thumbHost()
    try {
      const localUrl = `blob:pulse-frame-${made + 1}`
      stop = api.start({ key: id, video: () => video, offset: () => THUMB.peak })
      vi.advanceTimersByTime(4_000)
      await settle()
      unmountRow = api.mount(host, THUMB, at)
      await loadAll(exactUrl)
      expect(host.querySelector('img')?.getAttribute('src')).toBe(localUrl)
      expect(requested(sheet(3))).toBeUndefined()

      setPictures(false)
      await settle()
      expect(host.querySelector('img')).toBeNull()
      expect(revokeObjectURL).toHaveBeenCalledWith(localUrl)
      expect(revokeObjectURL).toHaveBeenCalledWith(exactUrl)

      setPictures(true)
      await loadAll(sheet(3))
      expect(list.querySelector('.pmf-thumb')).toBe(host)
      expect(host.querySelector('.pmf-tile img')?.getAttribute('src')).toBe(sheet(3))
      expect(host.hasAttribute('data-has')).toBe(true)
      expect(frameAsks(id)).toEqual([[{ type: 'MOMENT_PICTURE', action: 'vodFrame', vodId: id, seconds: THUMB.peak, height: 360 }]])
    } finally {
      stop()
      unmountRow()
      setPictures(true)
      vi.useRealTimers()
      visibility.mockRestore()
      blob.mockRestore()
      context.mockRestore()
    }
  })

  it('shows an ordinary row tile while a shared card frame is pending, then upgrades without another exact request', async () => {
    const id = '2905053875'
    const at: MomentPictureAt = { key: null, vodId: id }
    const sheet = (n: number) => SHEET(n).replace('2905053845', id)
    vodReplies.set(id, { sheets: [1, 2, 3, 4].map(sheet), cols: 5, rows: 10, count: 200, interval: 30 })
    const reply = sendMessage.getMockImplementation()!
    let land: (frame: Awaited<ReturnType<typeof reply>>) => void = () => undefined
    const pending = new Promise<Awaited<ReturnType<typeof reply>>>(resolve => { land = resolve })
    sendMessage.mockImplementation(message => message.action === 'vodFrame' && message.vodId === id ? pending : reply(message))
    const card = cardHost()
    const unmountCard = api.mount(card, CARD, at)
    const { host, list } = thumbHost()
    const unmountRow = api.mount(host, THUMB, at)
    try {
      await loadAll(sheet(3))
      expect(host.querySelector('.pmf-tile img')?.getAttribute('src')).toBe(sheet(3))
      expect(card.querySelector('.pmf-chip')?.textContent).not.toBe('Twitch VOD frame')
      expect(frameAsks(id)).toHaveLength(1)

      const exactUrl = `blob:pulse-frame-${made + 1}`
      land({ type: 'MOMENT_PICTURE', frame: FRAME })
      await loadAll(exactUrl)
      expect(card.querySelector('.pmf-chip')?.textContent).toBe('Twitch VOD frame')
      expect(list.querySelector('.pmf-thumb')).toBe(host)
      expect(host.querySelector('img')?.getAttribute('src')).toBe(exactUrl)
      expect(frameAsks(id)).toEqual([[{ type: 'MOMENT_PICTURE', action: 'vodFrame', vodId: id, seconds: THUMB.peak, height: 360 }]])
      expect(sendMessage.mock.calls.filter(([message]) => message.action === 'vod' && message.vodId === id)).toHaveLength(1)
    } finally {
      land({ type: 'MOMENT_PICTURE', frame: null })
      sendMessage.mockImplementation(reply)
      unmountRow()
      unmountCard()
    }
  })

  it('evicts the oldest shared exact frame back to its loaded tile without disturbing a retained neighboring row', async () => {
    const id = '2905053876'
    const at: MomentPictureAt = { key: null, vodId: id }
    const sheet = (n: number) => SHEET(n).replace('2905053845', id)
    vodReplies.set(id, { sheets: [1, 2, 3, 4].map(sheet), cols: 5, rows: 10, count: 200, interval: 30 })
    frameReplies.set(id, FRAME)
    const shifted = (index: number) => ({ ...THUMB, from: THUMB.from + index * 60, to: THUMB.to + index * 60, peak: THUMB.peak + index * 60 })
    const readCard = async (index: number) => {
      const url = `blob:pulse-frame-${made + 1}`
      const unmount = api.mount(cardHost(), { ...shifted(index), kind: 'card' }, at)
      try { await loadAll(url) } finally { unmount() }
      return url
    }
    const { host } = thumbHost()
    const { host: neighbor } = thumbHost()
    const unmountRow = api.mount(host, THUMB, at)
    let unmountNeighbor: () => void = () => undefined
    try {
      await loadAll(sheet(3))
      const firstUrl = await readCard(0)
      expect(host.querySelector('img')?.getAttribute('src')).toBe(firstUrl)
      const revokedBefore = revokeObjectURL.mock.calls.length

      unmountNeighbor = api.mount(neighbor, shifted(1), at)
      await loadAll(sheet(3))
      const neighborUrl = await readCard(1)
      expect(neighbor.querySelector('img')?.getAttribute('src')).toBe(neighborUrl)
      // The first two plus 47 more requests exceed the remote cache's 48 entries.
      for (let index = 2; index < 49; index++) await readCard(index)

      expect(revokeObjectURL.mock.calls.slice(revokedBefore)).toEqual([[firstUrl]])
      expect(host.querySelector('.pmf-tile img')?.getAttribute('src')).toBe(sheet(3))
      expect(host.hasAttribute('data-has')).toBe(true)
      expect(neighbor.querySelector('img')?.getAttribute('src')).toBe(neighborUrl)
      expect(revokeObjectURL).not.toHaveBeenCalledWith(neighborUrl)
      expect(frameAsks(id)).toEqual(Array.from({ length: 49 }, (_, index) => [{
        type: 'MOMENT_PICTURE', action: 'vodFrame', vodId: id, seconds: THUMB.peak + index * 60, height: 360,
      }]))
    } finally {
      unmountNeighbor()
      unmountRow()
    }
  })

  it('shows a row its VOD tile while its exact read waits its turn, then the exact frame', async () => {
    const id = '2905053878'
    const at: MomentPictureAt = { key: null, vodId: id }
    const sheet = (n: number) => SHEET(n).replace('2905053845', id)
    vodReplies.set(id, { sheets: [1, 2, 3, 4].map(sheet), cols: 5, rows: 10, count: 200, interval: 30 })
    const reply = sendMessage.getMockImplementation()!
    let land: (frame: Awaited<ReturnType<typeof reply>>) => void = () => undefined
    const pending = new Promise<Awaited<ReturnType<typeof reply>>>(resolve => { land = resolve })
    sendMessage.mockImplementation(message => message.action === 'vodFrame' && message.vodId === id ? pending : reply(message))
    const { host } = thumbHost()
    const unmount = api.mount(host, { ...THUMB, exact: true }, at)
    try {
      await loadAll(sheet(3))
      expect(host.querySelector('.pmf-tile img')?.getAttribute('src')).toBe(sheet(3))
      expect(frameAsks(id)).toEqual([[{ type: 'MOMENT_PICTURE', action: 'vodFrame', vodId: id, seconds: THUMB.peak, height: 160 }]])

      const exactUrl = `blob:pulse-frame-${made + 1}`
      land({ type: 'MOMENT_PICTURE', frame: FRAME })
      await loadAll(exactUrl)
      expect(host.querySelector('img')?.getAttribute('src')).toBe(exactUrl)
      expect(frameAsks(id)).toHaveLength(1)
    } finally {
      land({ type: 'MOMENT_PICTURE', frame: null })
      sendMessage.mockImplementation(reply)
      unmount()
    }
  })

  it('reads at most two exact frames at once, a card first, and hands a stalled read on after 15 s', async () => {
    const id = '2905053877'
    const at: MomentPictureAt = { key: null, vodId: id }
    const reply = sendMessage.getMockImplementation()!
    type Reply = Awaited<ReturnType<typeof reply>>
    const lands: Array<(frame: Reply) => void> = []
    sendMessage.mockImplementation(message => message.action === 'vodFrame' && message.vodId === id
      ? new Promise<Reply>(resolve => { lands.push(resolve) })
      : reply(message))
    const shifted = (index: number) => ({ ...THUMB, from: THUMB.from + index * 60, to: THUMB.to + index * 60, peak: THUMB.peak + index * 60, exact: true })
    const asked = () => frameAsks(id).map(([message]) => `${(message as { seconds?: number }).seconds} ${(message as { height?: number }).height}`)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const unmounts: Array<() => void> = []
    try {
      for (let index = 0; index < 3; index++) unmounts.push(api.mount(thumbHost().host, shifted(index), at))
      await vi.advanceTimersByTimeAsync(0)
      expect(asked()).toEqual([`${THUMB.peak} 160`, `${THUMB.peak + 60} 160`])

      // A card goes ahead of the row still waiting.
      unmounts.push(api.mount(cardHost(), { ...shifted(5), kind: 'card' }, at))
      await vi.advanceTimersByTimeAsync(0)
      expect(asked()).toHaveLength(2)
      lands[0]({ type: 'MOMENT_PICTURE', frame: null })
      await vi.advanceTimersByTimeAsync(0)
      expect(asked()[2]).toBe(`${THUMB.peak + 300} 360`)

      // Twitch never answers the other two; their turns end at 15 s.
      await vi.advanceTimersByTimeAsync(14_990)
      expect(asked()).toHaveLength(3)
      await vi.advanceTimersByTimeAsync(10)
      expect(asked()[3]).toBe(`${THUMB.peak + 120} 160`)
    } finally {
      for (const land of lands) land({ type: 'MOMENT_PICTURE', frame: null })
      sendMessage.mockImplementation(reply)
      for (const unmount of unmounts) unmount()
      await vi.advanceTimersByTimeAsync(15_000)
      vi.useRealTimers()
    }
  })

  it('reads a small exact frame for a row, the exact frame for a card, and a row reuses a card frame it finds', async () => {
    const id = '2905053850'
    const at: MomentPictureAt = { ...AT, vodId: id, vodOriginDeltaSeconds: 1500 }
    vodReplies.set(id, { sheets: [1, 2, 3, 4].map(SHEET), cols: 5, rows: 10, count: 200, interval: 30 })
    frameReplies.set(id, FRAME)
    const { host } = thumbHost()
    const unmountRow = api.mount(host, { ...THUMB, exact: true }, at)
    await load(`blob:pulse-frame-${made + 1}`)
    expect(host.hasAttribute('data-has')).toBe(true)
    // Stream second 3049 is VOD second 1549.
    expect(frameAsks(id)).toEqual([[{ type: 'MOMENT_PICTURE', action: 'vodFrame', vodId: id, seconds: 1549, height: 160 }]])
    unmountRow()

    const card = cardHost()
    const unmount = api.mount(card, CARD, at)
    const cardUrl = `blob:pulse-frame-${made + 1}`
    await load(cardUrl)
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('Twitch VOD frame')
    expect(card.querySelector('.pmf-pic')!.getAttribute('aria-label')).toBe('Picture at 0:50:49: Twitch VOD frame')
    expect(frameAsks(id)[1]).toEqual([{ type: 'MOMENT_PICTURE', action: 'vodFrame', vodId: id, seconds: 1549, height: 360 }])
    unmount()

    // A row takes the card's larger frame without asking for one of its own.
    const { host: again } = thumbHost()
    const unmountAgain = api.mount(again, { ...THUMB, exact: true }, at)
    await load(cardUrl)
    expect(again.querySelector('img')!.getAttribute('src')).toBe(cardUrl)
    expect(frameAsks(id)).toHaveLength(2)
    unmountAgain()
  })

  it('drops a shared row frame on VOD release and ignores a late image load after pictures are disabled', async () => {
    const [first, second] = ['2905053871', '2905053872']
    const at: MomentPictureAt = { key: null, vodId: first }
    frameReplies.set(first, FRAME)
    frameReplies.set(second, FRAME)
    const card = cardHost()
    const unmountCard = api.mount(card, CARD, at)
    const firstUrl = `blob:pulse-frame-${made + 1}`
    await load(firstUrl)
    const { host } = thumbHost()
    const unmountRow = api.mount(host, THUMB, at)
    await load(firstUrl)
    expect(host.hasAttribute('data-has')).toBe(true)
    unmountCard()

    // A different VOD releases the old object URL and its mounted row.
    const next = api.mount(card, CARD, { key: null, vodId: second })
    await settle()
    expect(revokeObjectURL).toHaveBeenCalledWith(firstUrl)
    expect(host.hasAttribute('data-has')).toBe(false)
    expect(host.querySelector('img')).toBeNull()
    const secondUrl = `blob:pulse-frame-${made}`
    const { host: secondRow } = thumbHost()
    const unmountSecond = api.mount(secondRow, THUMB, { key: null, vodId: second })
    await settle()
    const waiting = requested(secondUrl)!
    expect(waiting).toBeDefined()

    setPictures(false)
    waiting.dispatchEvent(new Event('load'))
    await settle()
    expect(secondRow.querySelector('img')).toBeNull()
    expect(revokeObjectURL).toHaveBeenCalledWith(secondUrl)
    setPictures(true)
    await settle()
    expect(secondRow.querySelector('img')).toBeNull()
    expect(frameAsks(first)).toHaveLength(1)
    expect(frameAsks(second)).toHaveLength(1)
    unmountSecond()
    next()
    unmountRow()
  })

  it('uses the kept small frame when a larger pending frame fails, without asking for another', async () => {
    const id = '2905053873'
    const at: MomentPictureAt = { key: null, vodId: id }
    frameReplies.set(id, FRAME)
    const { host: exact } = thumbHost()
    const unmountExact = api.mount(exact, { ...THUMB, exact: true }, at)
    const smallUrl = `blob:pulse-frame-${made + 1}`
    await load(smallUrl)
    unmountExact()

    const reply = sendMessage.getMockImplementation()!
    let land: (frame: Awaited<ReturnType<typeof reply>>) => void = () => undefined
    const pending = new Promise<Awaited<ReturnType<typeof reply>>>(resolve => { land = resolve })
    sendMessage.mockImplementation(message => message.action === 'vodFrame' ? pending : reply(message))
    const unmountCard = api.mount(cardHost(), CARD, at)
    const { host } = thumbHost()
    const unmountRow = api.mount(host, THUMB, at)
    try {
      await settle()
      expect(frameAsks(id)).toEqual([
        [{ type: 'MOMENT_PICTURE', action: 'vodFrame', vodId: id, seconds: THUMB.peak, height: 160 }],
        [{ type: 'MOMENT_PICTURE', action: 'vodFrame', vodId: id, seconds: THUMB.peak, height: 360 }],
      ])
      expect(host.hasAttribute('data-has')).toBe(false)
      land({ type: 'MOMENT_PICTURE', frame: null })
      await load(smallUrl)
      expect(host.querySelector('img')?.getAttribute('src')).toBe(smallUrl)
      expect(host.hasAttribute('data-has')).toBe(true)
      expect(frameAsks(id)).toHaveLength(2)
    } finally {
      sendMessage.mockImplementation(reply)
      unmountRow()
      unmountCard()
    }
  })

  it("falls back to the VOD tile when Twitch gives no frame, and asks again next time", async () => {
    const id = '2905053851'
    const at: MomentPictureAt = { ...AT, vodId: id }
    vodReplies.set(id, { sheets: [1, 2, 3, 4].map(SHEET), cols: 5, rows: 10, count: 200, interval: 30 })
    frameReplies.set(id, { error: 'not_recorded_yet' })
    const card = cardHost()
    const unmount = api.mount(card, CARD, at)
    await load(SHEET(3))
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('Twitch VOD preview')
    unmount()
    const again = api.mount(card, CARD, at)
    await load(SHEET(3))
    expect(frameAsks(id)).toHaveLength(2)
    again()
  })

  it("releases a VOD's frames when another VOD's are asked for, and when Moment pictures is turned off", async () => {
    const [first, second] = ['2905053852', '2905053853']
    frameReplies.set(first, FRAME)
    frameReplies.set(second, FRAME)
    const card = cardHost()
    const unmount = api.mount(card, CARD, { ...AT, vodId: first })
    const firstUrl = `blob:pulse-frame-${made + 1}`
    await load(firstUrl)
    unmount()
    expect(revokeObjectURL).not.toHaveBeenCalledWith(firstUrl)

    const next = api.mount(card, CARD, { ...AT, vodId: second })
    const secondUrl = `blob:pulse-frame-${made + 1}`
    await load(secondUrl)
    expect(revokeObjectURL).toHaveBeenCalledWith(firstUrl)
    expect(revokeObjectURL).not.toHaveBeenCalledWith(secondUrl)

    setPictures(false)
    await settle()
    expect(revokeObjectURL).toHaveBeenCalledWith(secondUrl)
    expect(card.childElementCount).toBe(0)
    setPictures(true)
    next()
  })

  it("answers a save this tab holds no frame of with its card's VOD frame, once, after a short wait", async () => {
    const id = '2905053881'
    const other = '2905053882'
    const at: MomentPictureAt = { key: null, vodId: id, vodOriginDeltaSeconds: 1500 }
    frameReplies.set(id, FRAME)
    frameReplies.set(other, FRAME)
    const card = cardHost()
    const unmountCard = api.mount(card, CARD, at)
    await load(`blob:pulse-frame-${made + 1}`)
    expect(card.querySelector('.pmf-chip')!.textContent).toBe('Twitch VOD frame')
    const answers = () => sendMessage.mock.calls.map(([message]) => message).filter(message => message.action === 'frame')
    const before = answers().length
    const realFetch = globalThis.fetch
    globalThis.fetch = vi.fn(async () => ({ blob: async () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }) })) as unknown as typeof fetch
    const want = { token: '00000000-0000-4000-8000-000000000001', vod: id, from: 3019, to: 3109, peak: 3049, until: Date.now() + 60_000 }
    const tell = (wants: unknown[]) => { for (const listener of messageListeners) listener({ type: 'MOMENT_PICTURE_WANTS', wants }) }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      // Another VOD's save: the panel names no VOD start for it, so it gets nothing.
      tell([want, { ...want, token: '00000000-0000-4000-8000-000000000002', vod: other }])
      await vi.advanceTimersByTimeAsync(5_990)
      expect(answers()).toHaveLength(before)
      await vi.advanceTimersByTimeAsync(60)
    } finally {
      vi.useRealTimers()
    }
    for (let tick = 0; tick < 4; tick++) await settle()
    expect(answers().slice(before)).toEqual([{ type: 'MOMENT_PICTURE', action: 'frame', token: want.token, image: 'data:image/jpeg;base64,/9j/2Q==', offset: 3049 }])
    // The card's frame, not another read of Twitch.
    expect(frameAsks(id)).toHaveLength(1)
    expect(frameAsks(other)).toHaveLength(0)
    tell([])
    globalThis.fetch = realFetch
    unmountCard()
  })
})

/** A row's picture through a remount in the same render: its VOD id arriving, or a move in or out of the top 3. */
describe('Row pictures through a remount', () => {
  const LIVE: MomentPictureAt = { api: 'https://api.streampulse.stream/', key: '319006602598', login: 'forsen' }
  const LIVE_PICTURE = 'https://api.streampulse.stream/v1/analytics/moments/picture?stream=319006602598&t=3049&login=forsen'
  const WITH_VOD: MomentPictureAt = { ...LIVE, vodId: '2905053890' }
  const VOD_PICTURE = `${LIVE_PICTURE}&vod=2905053890`

  it('keeps the picture until the new mount has its own when the VOD id arrives', async () => {
    const { host, list } = thumbHost()
    const unmountLive = api.mount(host, THUMB, LIVE)
    await load(LIVE_PICTURE)
    const first = requested(LIVE_PICTURE)!
    expect(host.firstChild).toBe(first)

    unmountLive()
    const unmount = api.mount(host, THUMB, WITH_VOD)
    await settle()
    expect(requested(VOD_PICTURE)).toBeDefined()
    expect(host.firstChild).toBe(first)
    expect(host.hasAttribute('data-has')).toBe(true)
    expect(list.hasAttribute('data-pmf-pictures')).toBe(true)

    await load(VOD_PICTURE)
    expect(host.firstChild).toBe(requested(VOD_PICTURE))
    expect(host.childNodes).toHaveLength(1)
    unmount()
  })

  it.each([
    ['another stream', { ...LIVE, key: '319006602599' }],
    ['a timing correction', { ...LIVE, vodOriginDeltaSeconds: 12 }],
  ])('takes the picture down at once for %s', async (_, next) => {
    const { host, list } = thumbHost()
    const unmountFirst = api.mount(host, THUMB, LIVE)
    await load(LIVE_PICTURE)
    expect(host.hasAttribute('data-has')).toBe(true)

    unmountFirst()
    const unmount = api.mount(host, THUMB, next)
    expect(host.firstChild).toBeNull()
    expect(host.hasAttribute('data-has')).toBe(false)
    expect(list.hasAttribute('data-pmf-pictures')).toBe(false)
    unmount()
  })

  it('takes the picture down when no mount takes the row over', async () => {
    const { host, list } = thumbHost()
    const unmount = api.mount(host, THUMB, LIVE)
    await load(LIVE_PICTURE)
    unmount()
    await Promise.resolve()
    expect(host.firstChild).toBeNull()
    expect(host.hasAttribute('data-has')).toBe(false)
    expect(list.hasAttribute('data-pmf-pictures')).toBe(false)
  })

  it('never shows a picture the old mount was still loading', async () => {
    const { host } = thumbHost()
    const unmountLive = api.mount(host, THUMB, LIVE)
    await settle()
    const late = requested(LIVE_PICTURE)!
    unmountLive()
    const unmount = api.mount(host, THUMB, WITH_VOD)
    late.dispatchEvent(new Event('load'))
    await settle()
    expect(host.contains(late)).toBe(false)
    expect(host.hasAttribute('data-has')).toBe(false)

    await load(VOD_PICTURE)
    expect(host.firstChild).toBe(requested(VOD_PICTURE))
    unmount()
  })

  it('takes a kept picture down when pictures are switched off, and shows the new one once back on', async () => {
    const { host, list } = thumbHost()
    const unmountLive = api.mount(host, THUMB, LIVE)
    await load(LIVE_PICTURE)
    unmountLive()
    const unmount = api.mount(host, THUMB, WITH_VOD)
    setPictures(false)
    expect(host.firstChild).toBeNull()
    expect(list.hasAttribute('data-pmf-pictures')).toBe(false)

    setPictures(true)
    await load(VOD_PICTURE)
    expect(host.firstChild).toBe(requested(VOD_PICTURE))
    expect(list.hasAttribute('data-pmf-pictures')).toBe(true)
    unmount()
  })
})
