/**
 * The session header's games row on a phone (F1, 12-12: two rows and "+N more"): how many games to show so the
 * list keeps to two rows with the "+N more" button at the end of the second. Works on the boxes the browser laid
 * out with every game showing.
 *
 * @param boxes each game's box, in list order (top and right edges, in px)
 * @param rowRight the right edge of the row's content box
 * @param gap the row's column gap
 * @param moreWidth the "+N more" button's width
 * @returns null when every game fits in two rows, else how many to show (at least one)
 */
export function sessionGamesFold(
  boxes: readonly { top: number; right: number }[],
  rowRight: number,
  gap: number,
  moreWidth: number,
): number | null {
  const rows: number[] = []
  for (const box of boxes) if (!rows.some((top) => Math.abs(top - box.top) < 2)) rows.push(box.top)
  if (rows.length <= 2) return null
  rows.sort((a, b) => a - b)
  const second = rows[1]!
  let shown = boxes.findIndex((box) => box.top > second + 1)
  // Back off until the button fits after the last game shown on the second row. A last game on the first row is
  // always fine: the button follows it there or starts the second row.
  while (shown > 1) {
    const last = boxes[shown - 1]!
    if (last.top < second - 1 || last.right + gap + moreWidth <= rowRight + 0.5) break
    shown -= 1
  }
  return Math.max(1, shown)
}
