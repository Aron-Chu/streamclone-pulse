/**
 * The worker's private store (privateExtensionStorage.ts) in memory, for tests
 * that run without IndexedDB:
 * vi.mock('../src/background/privateExtensionStorage.ts', () => import('./helpers/privateRecords.ts'))
 */
export const privateRecords = new Map<string, unknown>()
export const readPrivateRecord = async (key: string): Promise<unknown> => privateRecords.get(key)
export const writePrivateRecord = async (key: string, value: unknown): Promise<void> => {
  if (value == null) privateRecords.delete(key)
  else privateRecords.set(key, value)
}
