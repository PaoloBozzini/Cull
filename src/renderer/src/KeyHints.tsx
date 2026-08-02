import { hintsFor, isRange, type HintView } from './hints'
import { useLibrary } from './store'

/**
 * The keys available in the current view.
 *
 * Rendered per view rather than once in the topbar, because the loupe and
 * compare cover the topbar entirely — which hid the hints at exactly the point
 * the most keys became available.
 */
export function KeyHints({ view }: { view: HintView }): React.JSX.Element | null {
  const { showHints, toggleHints } = useLibrary()

  if (!showHints) return null

  return (
    <span className={`keys keys-${view}`}>
      {hintsFor(view).map((hint) => (
        <span key={hint.label}>
          {isRange(hint) ? (
            <>
              <kbd>{hint.keys[0]}</kbd>–<kbd>{hint.keys[1]}</kbd>
            </>
          ) : (
            hint.keys.map((key) => <kbd key={key}>{key}</kbd>)
          )}{' '}
          {hint.label}
        </span>
      ))}

      <button
        type="button"
        className="hint-dismiss"
        title="Hide hints (press ? to bring them back)"
        aria-label="Hide keyboard hints"
        onClick={toggleHints}
      >
        ×
      </button>
    </span>
  )
}
