import { Children, Fragment, cloneElement, isValidElement, type ReactNode } from 'react'

type Heading = { id?: string; className?: string; children?: ReactNode }
type WithChildren = { children?: ReactNode }

/** Direct children of a node, with fragments opened and every element still keyed. */
function flatten(children: ReactNode, prefix = ''): ReactNode[] {
  const out: ReactNode[] = []
  for (const child of Children.toArray(children)) {
    if (isValidElement<WithChildren>(child) && child.type === Fragment) {
      out.push(...flatten(child.props.children, `${prefix}${child.key ?? ''}/`))
    } else if (isValidElement(child) && prefix) {
      out.push(cloneElement(child, { key: `${prefix}${child.key ?? ''}` }))
    } else {
      out.push(child)
    }
  }
  return out
}

/**
 * An `<h2 id>` with a `#` link to itself beside it. The link sits next to the heading, not in it, so the
 * heading's name stays its own words, and it is a real link: named, in the tab order, and shown on
 * focus and on touch screens (review, 30 Nov: a mouse-only link left keyboard and phone readers out).
 */
function withHash(node: ReactNode): ReactNode {
  if (!isValidElement<Heading>(node) || node.type !== 'h2' || !node.props.id) return node
  // A heading only screen readers hear has nothing on screen to link beside.
  if (node.props.className?.split(' ').includes('sr-only')) return node
  const id = node.props.id
  return (
    <div key={node.key ?? id} className="legal-head">
      {node}
      <a className="legal-hash" href={`#${id}`} aria-label="Link to this section" aria-describedby={id}>#</a>
    </div>
  )
}

/**
 * A legal page's body (Privacy, Terms; board site-pages-30nov, Legal reader ★A,
 * 30 Nov): every section stays open, and each top-level `<h2 id>` (or the one a
 * `<section>` opens with) gets a `#` link to itself, so a heading can be shared.
 *
 * It adds the links at render time, so a page file needs only this wrapper:
 * no heading or paragraph line moves, which keeps edits to the text (from
 * other branches) applying cleanly.
 */
export function LegalSections({ children }: { children: ReactNode }) {
  return (
    <>
      {flatten(children).map((node) => {
        if (isValidElement<WithChildren>(node) && node.type === 'section') {
          const [first, ...rest] = flatten(node.props.children)
          return cloneElement(node, undefined, withHash(first), ...rest)
        }
        return withHash(node)
      })}
    </>
  )
}
