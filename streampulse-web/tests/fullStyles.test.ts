import { expect, it } from 'vitest'
import { turnOnFullStyles } from '../src/lib/fullStyles'

function head() {
  const element = document.createElement('div')
  element.innerHTML = '<style data-first-screen></style><link rel="preload" as="style" data-full-styles href="/a.css"><link rel="preload" as="style" data-full-styles href="/b.css"><link rel="preload" as="font" href="/f.woff2">'
  return element
}

it('turns the sheets on where they stand and waits for all of them', async () => {
  const page = head()
  let done = false
  const ready = turnOnFullStyles(page).then(() => { done = true })
  const links = [...page.querySelectorAll('link')]
  expect(links.map((link) => link.rel)).toEqual(['stylesheet', 'stylesheet', 'preload'])
  links[0].dispatchEvent(new Event('load'))
  await Promise.resolve()
  expect(done).toBe(false)
  expect(page.querySelector('[data-first-screen]')).not.toBeNull()
  links[1].dispatchEvent(new Event('load'))
  await ready
  expect(page.querySelector('[data-first-screen]')).toBeNull()
})

it('goes on without a sheet that fails, and keeps the first-screen rules', async () => {
  const page = head()
  const ready = turnOnFullStyles(page)
  const [a, b] = page.querySelectorAll('link')
  a.dispatchEvent(new Event('load'))
  b.dispatchEvent(new Event('error'))
  await ready
  expect(page.querySelector('[data-first-screen]')).not.toBeNull()
})

it('resolves at once in a page with plain links', async () => {
  await expect(turnOnFullStyles(document.createElement('div'))).resolves.toBeUndefined()
})
