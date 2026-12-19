import { afterEach, describe, expect, it } from 'vitest'
import { keepPrerenderedRecapSummary, prerenderedRecapNodes } from '../src/ui/reviewedRecapTemplate'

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

  it('holds nothing when the summary was not taken from #root', () => {
    keepPrerenderedRecapSummary(page('<article data-recap-summary><h1>Fixture recap</h1></article>', ''))
    keepPrerenderedRecapSummary(page('<p>Something else</p>', '<article data-recap-summary><h1>Build copy</h1></article>'))
    expect(prerenderedRecapNodes('/analytics/fixturechan/123')).toBeNull()
    keepPrerenderedRecapSummary(page('<p>Loading</p>', '', false))
    expect(prerenderedRecapNodes('/analytics/fixturechan/123')).toBeNull()
  })
})
