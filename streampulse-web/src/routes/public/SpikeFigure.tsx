/** The moments guide's example: 30 seconds of stream time with the spike's minute in the middle. Shared by every language. */
export function SpikeFigure({ caption, note }: { caption: string; note: string }) {
  return <figure>
    <figcaption>{caption}</figcaption>
    <strong>1:27:00</strong>
    <svg aria-hidden="true" viewBox="0 0 300 36" stroke="currentColor">
      {Array.from({ length: 31 }, (_, i) => <line key={i} x1={i * 10} x2={i * 10} y1={i % 5 ? 26 : 16} y2="36" />)}
      <line x1="150" x2="150" y2="36" strokeWidth="3" />
    </svg>
    <div><span>1:26:45</span><span>1:27:15</span></div>
    <p>{note}</p>
  </figure>
}
