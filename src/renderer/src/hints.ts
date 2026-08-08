/**
 * Which keys are worth showing, per view.
 *
 * Per-view rather than one shared legend: compare has keys that exist nowhere
 * else, and the loupe has more relevant keys than fit alongside a filename and
 * an EXIF line.
 */

export type HintView = 'grid' | 'loupe' | 'compare'

export interface Hint {
  /** Rendered as separate <kbd> elements. */
  keys: string[]
  label: string
}

const NAVIGATE: Hint = { keys: ['←', '→'], label: 'move' }
const FLAGS: Hint[] = [
  { keys: ['P'], label: 'pick' },
  { keys: ['X'], label: 'reject' },
  { keys: ['U'], label: 'clear' },
  { keys: ['1', '5'], label: 'rate' },
  { keys: ['6', '9'], label: 'colour' },
  { keys: ['T'], label: 'tags' }
]

export function hintsFor(view: HintView): Hint[] {
  switch (view) {
    case 'grid':
      return [
        NAVIGATE,
        ...FLAGS,
        { keys: ['Enter'], label: 'loupe' },
        { keys: ['C'], label: 'compare' },
        { keys: ['O'], label: 'edit' }
      ]

    case 'loupe':
      return [
        NAVIGATE,
        ...FLAGS,
        // + / - is not listed: the legend is full, and the loupe zooms on the
        // scroll wheel as well as on Z, so it is the one key here that has two
        // other ways in.
        { keys: ['Z'], label: 'fit / 1:1' },
        { keys: ['I'], label: 'exif' },
        { keys: ['H'], label: 'histogram' },
        { keys: ['O'], label: 'edit' },
        { keys: ['C'], label: 'compare' },
        { keys: ['Esc'], label: 'grid' }
      ]

    // Tab exists only here, so it leads.
    case 'compare':
      return [
        { keys: ['Tab'], label: 'swap side' },
        NAVIGATE,
        ...FLAGS,
        { keys: ['Z'], label: 'fit / 1:1' },
        { keys: ['C'], label: 'exit' },
        { keys: ['Esc'], label: 'grid' }
      ]
  }
}

/** Rendered between the two keys of a range, e.g. 1–5. */
export function isRange(hint: Hint): boolean {
  return hint.keys.length === 2 && hint.keys.every((key) => key.length === 1 && /[0-9]/.test(key))
}
