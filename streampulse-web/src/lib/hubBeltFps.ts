/**
 * The Hub belt's paint cap, a build-time look switch (12-12). The belt draws every frame unless the build sets
 * VITE_HUB_BELT_FPS to a rate from 10 to 120, so a 30 fps build can be compared with the uncapped one side by
 * side before either look is picked. The belt's speed follows elapsed time either way; the cap only skips paints.
 * Unset, 0 or anything outside 10-120: no cap.
 */
export function hubBeltFpsCap(value: string | undefined = import.meta.env.VITE_HUB_BELT_FPS): number {
  const rate = Number(value?.trim() || 0)
  return Number.isFinite(rate) && rate >= 10 && rate <= 120 ? rate : 0
}
