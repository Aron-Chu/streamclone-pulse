/**
 * The game a moment was played in, as the panel knew it when the moment was
 * saved or watched. Kept on this device beside the save or History entry and
 * never posted: the hosted bookmark has no field for it. Only the name and
 * Twitch's numeric category id are kept; box art is resolved from the id.
 */
export interface KeptGame {
  name: string
  categoryId?: string
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** A clean copy of a game to keep, or undefined for anything else. */
export function keptGame(raw: unknown): KeptGame | undefined {
  if (!record(raw) || !Object.keys(raw).every(k => k === 'name' || k === 'categoryId')) return undefined
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!name || name.length > 100 || /\p{Cc}/u.test(name)) return undefined
  if (raw.categoryId === undefined) return { name }
  return typeof raw.categoryId === 'string' && /^\d{1,20}$/.test(raw.categoryId) ? { name, categoryId: raw.categoryId } : undefined
}

/** Whether a message's optional `game` field is absent or a game to keep exactly as sent. */
export function validOptionalGame(raw: unknown): boolean {
  if (raw === undefined) return true
  const game = keptGame(raw)
  return !!game && game.name === (raw as KeptGame).name
}
