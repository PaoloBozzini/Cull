/** Geometry for a windowed grid. Pure, so the maths is testable without a DOM. */

export interface GridMetrics {
  /** Width available for cells, excluding padding. */
  viewportWidth: number
  viewportHeight: number
  scrollTop: number
  /** Smallest acceptable cell width; columns grow to fill the leftover. */
  minCellWidth: number
  cellHeight: number
  gap: number
}

export interface GridWindow {
  columns: number
  rows: number
  /** Total scrollable height, so the scrollbar matches the full day. */
  totalHeight: number
  /** Inclusive index of the first item to render. */
  startIndex: number
  /** Exclusive index just past the last item to render. */
  endIndex: number
  /** Pixel offset of the first rendered row. */
  offsetY: number
}

/** Rows rendered beyond the viewport, so scrolling does not reveal gaps. */
export const OVERSCAN_ROWS = 2

/**
 * Works out which slice of a day to render.
 *
 * Column count mirrors what `repeat(auto-fill, minmax(N, 1fr))` would do, so
 * the windowed grid lays out identically to the plain one it replaces.
 */
export function gridWindow(itemCount: number, metrics: GridMetrics): GridWindow {
  const { viewportWidth, viewportHeight, scrollTop, minCellWidth, cellHeight, gap } = metrics

  const columns = Math.max(1, Math.floor((viewportWidth + gap) / (minCellWidth + gap)))
  const rows = Math.ceil(itemCount / columns)
  const rowHeight = cellHeight + gap
  // No trailing gap after the final row.
  const totalHeight = Math.max(0, rows * rowHeight - gap)

  const firstVisibleRow = Math.floor(Math.max(0, scrollTop) / rowHeight)
  const startRow = Math.max(0, firstVisibleRow - OVERSCAN_ROWS)
  const visibleRows = Math.ceil(viewportHeight / rowHeight)
  const endRow = Math.min(rows, firstVisibleRow + visibleRows + OVERSCAN_ROWS + 1)

  return {
    columns,
    rows,
    totalHeight,
    startIndex: startRow * columns,
    endIndex: Math.min(itemCount, endRow * columns),
    offsetY: startRow * rowHeight
  }
}

/** Scroll offset that brings an item fully into view, or null if it already is. */
export function scrollToIndex(
  index: number,
  metrics: Pick<GridMetrics, 'viewportHeight' | 'scrollTop' | 'cellHeight' | 'gap'>,
  columns: number
): number | null {
  const rowHeight = metrics.cellHeight + metrics.gap
  const row = Math.floor(index / Math.max(1, columns))
  const top = row * rowHeight
  const bottom = top + metrics.cellHeight

  if (top < metrics.scrollTop) return top
  if (bottom > metrics.scrollTop + metrics.viewportHeight) {
    return bottom - metrics.viewportHeight
  }
  return null
}
