import { afterEach, describe, expect, it } from 'vitest'
import { keepPrerenderedRecapSummary, placeServedNodes, prerenderedRecapNodes } from '../src/ui/reviewedRecapTemplate'

function page(rootHtml: string, templateHtml: string | null, prerendered = true) {
  document.body.innerHTML = ''
  const root = document.createElement('div')
  root.id = 'root'
  if (prerendered) root.setAttribute('data-prerendered', '')
  root.innerHTML = rootHtml
  document.body.append(root)
  if (templateHtml !== null) {
    const template = document.createElement('template')
    template.id = 'reviewed-recap-summary'
    template.dataset.canonicalPath = '/analytics/fixturechan/123'
    template.innerHTML = templateHtml
    document.body.append(template)
  }
  return root
}

const template = () => document.getElementById('reviewed-recap-summary') as HTMLTemplateElement

afterEach(() => { document.body.innerHTML = '' })

describe('the reviewed recap summary, written once in the document (one h1)', () => {
  it('copies the prerendered summary into the empty template before the app replaces #root', () => {
    const root = page('<article data-recap-summary><h1>Fixture recap</h1><p>Summary.</p></article>', '')
    keepPrerenderedRecapSummary(root)
    expect(template().innerHTML).toBe('<article data-recap-summary=""><h1>Fixture recap</h1><p>Summary.</p></article>')
    // The copy lives in the inert template: the page itself still has the one heading.
    expect(document.querySelectorAll('h1')).toHaveLength(1)
  })

  it('leaves a template that already has its summary as it is', () => {
    const root = page('<p>Something else</p>', '<article data-recap-summary><h1>Build copy</h1></article>')
    keepPrerenderedRecapSummary(root)
    expect(template().innerHTML).toBe('<article data-recap-summary=""><h1>Build copy</h1></article>')
  })

  it('does nothing without a prerendered #root or without the template', () => {
    const root = page('<p>Loading</p>', '', false)
    keepPrerenderedRecapSummary(root)
    expect(template().innerHTML).toBe('')
    const other = page('<article><h1>Help</h1></article>', null)
    expect(() => keepPrerenderedRecapSummary(other)).not.toThrow()
    expect(document.getElementById('reviewed-recap-summary')).toBeNull()
  })
})

describe('the served summary nodes, held for the boot copy', () => {
  it('holds the very nodes #root was served with, for that page only', () => {
    const root = page('<article data-recap-summary><h1>Fixture recap</h1></article>', '')
    const served = root.firstChild
    keepPrerenderedRecapSummary(root)
    expect(prerenderedRecapNodes('/analytics/fixturechan/123')).toEqual([served])
    expect(prerenderedRecapNodes('/analytics/fixturechan/123')?.[0]).toBe(served)
    expect(prerenderedRecapNodes('/analytics/otherchan')).toBeNull()
  })

  it('does not steal focus back after the reader moves to a different control', () => {
    const root = page('<article><a href="/recaps">Recaps</a></article>', '')
    const link = root.querySelector('a')!
    link.focus()
    keepPrerenderedRecapSummary(root)
    const nodes = prerenderedRecapNodes('/analytics/fixturechan/123')!
    const menu = document.createElement('button')
    const host = document.createElement('div')
    root.replaceChildren(menu, host)
    menu.focus()
    placeServedNodes(host, nodes)
    expect(document.activeElement).toBe(menu)
    menu.blur()
    placeServedNodes(host, nodes)
    expect(document.activeElement).toBe(document.body)
  })

  it('restores the control the reader moved to while the app started, not the one focused at boot', () => {
    const root = page('<article><a href="/recaps">Recaps</a><a href="/analytics">Analytics</a></article>', '')
    const [first, second] = root.querySelectorAll('a')
    first.focus()
    keepPrerenderedRecapSummary(root)
    const nodes = prerenderedRecapNodes('/analytics/fixturechan/123')!
    second.focus()
    // React's first commit empties #root, then the boot copy puts the same nodes back.
    const host = document.createElement('div')
    root.replaceChildren(host)
    placeServedNodes(host, nodes)
    expect(document.activeElement).toBe(second)
  })

  it('restores nothing after the reader blurred the summary while the app started', async () => {
    const root = page('<article><a href="/recaps">Recaps</a></article>', '')
    const link = root.querySelector('a')!
    link.focus()
    keepPrerenderedRecapSummary(root)
    const nodes = prerenderedRecapNodes('/analytics/fixturechan/123')!
    link.blur()
    await Promise.resolve()
    const host = document.createElement('div')
    root.replaceChildren(host)
    placeServedNodes(host, nodes)
    expect(document.activeElement).toBe(document.body)
  })

  it('stops following focus after the first placement, so a later move cannot be pulled back', () => {
    const root = page('<article><a href="/recaps">Recaps</a><a href="/analytics">Analytics</a></article>', '')
    const [first, second] = root.querySelectorAll('a')
    first.focus()
    keepPrerenderedRecapSummary(root)
    const nodes = prerenderedRecapNodes('/analytics/fixturechan/123')!
    const host = document.createElement('div')
    root.replaceChildren(host)
    placeServedNodes(host, nodes)
    expect(document.activeElement).toBe(first)
    second.focus()
    second.blur()
    const later = document.createElement('div')
    root.replaceChildren(later)
    placeServedNodes(later, nodes)
    expect(document.activeElement).toBe(document.body)
  })

  it('holds nothing when the summary was not taken from #root', () => {
    keepPrerenderedRecapSummary(page('<article data-recap-summary><h1>Fixture recap</h1></article>', ''))
    keepPrerenderedRecapSummary(page('<p>Something else</p>', '<article data-recap-summary><h1>Build copy</h1></article>'))
    expect(prerenderedRecapNodes('/analytics/fixturechan/123')).toBeNull()
    keepPrerenderedRecapSummary(page('<p>Loading</p>', '', false))
    expect(prerenderedRecapNodes('/analytics/fixturechan/123')).toBeNull()
  })
})
