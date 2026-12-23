/**
 * Scrolls a narrow, horizontally scrolling row of links so its current item (aria-current="page") is visible.
 * Only the row's own scroll position changes: focus and the page's scroll position stay where they are.
 */
export function revealCurrent(row: HTMLElement | null) {
  const item = row?.querySelector<HTMLElement>('[aria-current="page"]');
  if (row && item) revealItem(row, item);
}

/** The same for any item in the row. The margin keeps it clear of the row's faded edge. */
export function revealItem(row: HTMLElement, item: HTMLElement) {
  if (row.scrollWidth <= row.clientWidth) return;
  const start = item.offsetLeft - row.offsetLeft, end = start + item.offsetWidth, margin = 24;
  if (start - margin < row.scrollLeft) row.scrollLeft = Math.max(0, start - margin);
  else if (end + margin > row.scrollLeft + row.clientWidth) row.scrollLeft = end + margin - row.clientWidth;
}
