const sections = [
  { name: 'Reading', meta: '3 passages · 60 min', tasks: ['Matching headings', 'True / False / Not Given', 'Fill the gaps'], phase: 4 },
  { name: 'Listening', meta: '4 parts · 30 min', tasks: ['Parts 1–2: everyday', 'Parts 3–4: academic'], phase: 6 },
  { name: 'Writing', meta: '2 tasks · 60 min', tasks: ['Task 1: describe a chart', 'Task 2: essay'], phase: 3 },
  { name: 'Speaking', meta: '3 parts · 11–14 min', tasks: ['Part 1: interview', 'Part 2: long turn', 'Part 3: discussion'], phase: 7 },
]

export default function Practice() {
  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-[26px] font-bold">Practice</h1>
        <span className="rounded-xl bg-mint px-3 py-1.5 text-sm font-semibold text-brand">IELTS Academic</span>
      </header>

      {sections.map((s) => (
        <section key={s.name} className="flex flex-col gap-3 border-b border-line pb-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-semibold">{s.name}</h2>
            <p className="text-[13px] text-muted">{s.meta}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {s.tasks.map((t) => (
              <button
                key={t}
                type="button"
                disabled
                className="rounded-xl border border-line px-3.5 py-2 text-sm font-medium text-muted"
                title={`Coming in phase ${s.phase}`}
              >
                {t}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">Coming in phase {s.phase}</p>
        </section>
      ))}
    </div>
  )
}
