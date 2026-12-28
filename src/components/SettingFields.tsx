import { useId } from 'react'
import { BANDS, daysUntil, todayISO, type ExplainLang } from '../lib/profile'

// Controlled fields shared by the welcome screen and Settings.

export function ExplainLangField({ value, onChange }: { value: ExplainLang; onChange: (v: ExplainLang) => void }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <h2 id={id} className="text-base font-semibold">Explanation language</h2>
      <p className="text-[13px] text-muted">Questions stay in English. Feedback and explanations can be in Indonesian.</p>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-2 gap-1 rounded-xl bg-[#E9ECF1] p-1">
        {([
          ['en', 'English'],
          ['id', 'Bahasa Indonesia'],
        ] as [ExplainLang, string][]).map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={`h-10 rounded-lg text-sm font-semibold ${value === v ? 'bg-white text-ink shadow-sm' : 'text-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

const chip = (on: boolean) =>
  `h-11 rounded-xl text-[15px] font-semibold ${on ? 'border-2 border-brand bg-mint text-brand-dark' : 'border border-line text-ink hover:border-brand'}`

export function TargetBandField({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <h2 id={id} className="text-base font-semibold">Target band</h2>
      <p className="text-[13px] text-muted">The overall IELTS band you are aiming for. Feedback compares your work with it.</p>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-4 gap-2">
        {BANDS.map((b) => (
          <button key={b} type="button" role="radio" aria-checked={value === b} onClick={() => onChange(b)} className={chip(value === b)}>
            {b.toFixed(1)}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)} className={`col-span-4 ${chip(value === null)}`}>
          Not sure yet
        </button>
      </div>
    </div>
  )
}

export function TestDateField({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const id = useId()
  const days = value ? daysUntil(value) : null
  const hint =
    days === null ? "Leave it empty if you haven't booked yet."
    : days > 1 ? `${days} days from today.`
    : days === 1 ? 'Tomorrow.'
    : days === 0 ? 'Today. Good luck!'
    : 'This date has passed. Pick your next test date.'
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-base font-semibold">Test date</label>
      <div className="flex gap-2">
        <input
          id={id}
          type="date"
          min={todayISO()}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
          aria-describedby={`${id}-hint`}
          className="h-12 flex-1 rounded-xl border border-[#D0D5DD] bg-white px-4 text-base focus:outline-2 focus:outline-brand"
        />
        {value && (
          <button type="button" onClick={() => onChange(null)} className="h-12 rounded-xl border border-line px-4 text-sm font-semibold">
            Clear
          </button>
        )}
      </div>
      <p id={`${id}-hint`} className="text-[13px] text-muted">{hint}</p>
    </div>
  )
}
