/** 7TV is "7tv" in some emote keys and "seventv" in others. */
export const providerKey = (p: string | undefined) => {
  const v = (p ?? '').trim().toLowerCase()
  return v === '7tv' ? 'seventv' : v
}
