import { act, useEffect, useState } from 'react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import { noteServedPictures, retellFailedPictures } from '../src/lib/servedPictures'

function Face() {
  const [failed, setFailed] = useState(false)
  return failed ? <span>XQ</span> : <img src="https://pictures.test/a.png" alt="" onError={() => setFailed(true)} />
}
function Page() {
  useEffect(retellFailedPictures, [])
  return <Face />
}

let root: Root | undefined
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = '' })

function adopt(picture: { complete: boolean; naturalWidth: number }) {
  document.body.innerHTML = '<div id="root"><img src="https://pictures.test/a.png" alt=""></div>'
  const host = document.getElementById('root')!
  const img = host.querySelector('img')!
  for (const [name, value] of Object.entries({ currentSrc: img.src, ...picture })) Object.defineProperty(img, name, { value })
  noteServedPictures(host)
  act(() => { root = hydrateRoot(host, <Page />) })
  return host
}

it('swaps in the initials for a picture that failed before the page started', () => {
  expect(adopt({ complete: true, naturalWidth: 0 }).textContent).toBe('XQ')
})

it.each([
  ['loaded', { complete: true, naturalWidth: 112 }],
  ['still on its way', { complete: false, naturalWidth: 0 }],
])('leaves a picture that is %s', (_, picture) => {
  expect(adopt(picture).querySelector('img')).not.toBeNull()
})
