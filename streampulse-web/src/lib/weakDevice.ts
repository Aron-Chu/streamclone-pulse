/**
 * A clearly weak device, or one asked to save data: at most 4 processor threads, at most 4 GB of memory (Chrome only),
 * or the browser's data saver on. That is the cheap phone and the old two-core laptop. Motion there is drawn less
 * often, never removed. Unknown counts as not weak: Safari and Firefox report no memory, and a browser may hide the
 * thread count.
 */
interface DeviceHints {
  hardwareConcurrency?: number
  deviceMemory?: number
  connection?: { saveData?: boolean }
}

export function weakDevice(nav: DeviceHints | undefined = typeof navigator === 'undefined' ? undefined : (navigator as DeviceHints)): boolean {
  if (!nav) return false
  const { hardwareConcurrency: threads, deviceMemory: memory } = nav
  return (threads != null && threads > 0 && threads <= 4) || (memory != null && memory > 0 && memory <= 4) || nav.connection?.saveData === true
}
