import { FILTER_COLORS, RATING_THRESHOLDS, SIMPLE_FILTERS, countLabel, sameFilter } from './filters'
import { useLibrary } from './store'

export function FilterBar(): React.JSX.Element | null {
  const { library, filter, setFilter, photos, days, selectedDay } = useLibrary()

  if (!library || !selectedDay) return null

  const dayTotal = days.find((day) => day.day === selectedDay)?.total ?? photos.length

  return (
    <div className="filters">
      {SIMPLE_FILTERS.map(({ label, filter: candidate }) => (
        <button
          key={label}
          type="button"
          className={sameFilter(filter, candidate) ? 'chip active' : 'chip'}
          onClick={() => void setFilter(candidate)}
        >
          {label}
        </button>
      ))}

      <span className="sep" />

      {RATING_THRESHOLDS.map((min) => (
        <button
          key={min}
          type="button"
          title={`Rating ${min} or higher`}
          className={sameFilter(filter, { kind: 'rating', min }) ? 'chip active' : 'chip'}
          onClick={() => void setFilter({ kind: 'rating', min })}
        >
          ★{min}+
        </button>
      ))}

      <span className="sep" />

      {FILTER_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          title={`Colour label: ${color}`}
          aria-label={`Colour label: ${color}`}
          className={sameFilter(filter, { kind: 'color', color }) ? 'chip active' : 'chip'}
          onClick={() => void setFilter({ kind: 'color', color })}
        >
          <span className={`swatch ${color}`} />
        </button>
      ))}

      <span className="count">{countLabel(filter, photos.length, dayTotal)}</span>
    </div>
  )
}
