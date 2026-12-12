// These seven fixed header and footer symbols are present on every route.
// Keep the general icon renderer in the pages that actually need it.
const shapes = {
  Menu: 'M4 5H20 M4 12H20 M4 19H20',
  X: 'M6 6L18 18 M6 18L18 6',
  Check: 'M4 12L9 17L20 6',
  ChevronDown: 'M6 9L12 15L18 9',
  ArrowLeft: 'M19 12H5L12 5 M5 12L12 19',
  ArrowRight: 'M5 12H19L12 5 M19 12L12 19',
  Globe: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0 M2 12H22 M12 2C6.6 7 6.6 17 12 22C17.4 17 17.4 7 12 2Z',
}

export function ChromeGlyph({ name, size, className }: { name: keyof typeof shapes; size: number; className?: string }) {
  return <svg aria-hidden="true" className={className} width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d={shapes[name]} />
  </svg>
}
