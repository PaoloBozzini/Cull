import { UNKNOWN_DAY } from '@shared/library'
import { useLibrary } from './store'

export function DaysSidebar(): React.JSX.Element {
  const { library, days, selectedDay, selectDay } = useLibrary()

  const total = days.reduce((sum, day) => sum + day.total, 0)
  const picks = days.reduce((sum, day) => sum + day.picks, 0)

  return (
    <nav className="sidebar">
      <header className="library">
        <span className="name">{library?.name ?? 'No library'}</span>
        {library && (
          <span className="counts">
            {total} photo{total === 1 ? '' : 's'}
            {picks > 0 && ` · ${picks} picked`}
          </span>
        )}
      </header>

      {library && days.length === 0 && <p className="empty small">No days yet.</p>}

      <ul className="days">
        {days.map((day) => (
          <li key={day.day}>
            <button
              type="button"
              className={day.day === selectedDay ? 'day selected' : 'day'}
              onClick={() => void selectDay(day.day)}
            >
              <span className={day.day === UNKNOWN_DAY ? 'label unknown' : 'label'}>{day.day}</span>
              <span className="counts">
                {day.total}
                {day.picks > 0 && <em> · {day.picks}</em>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
