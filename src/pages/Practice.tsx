import { Link } from 'react-router-dom'

type Task = { label: string; to?: string; phase?: number }

const sections: { name: string; meta: string; tasks: Task[] }[] = [
  { name: 'Reading', meta: '3 passages · 60 min', tasks: [{ label: 'Mixed set', to: '/practice/reading?focus=mixed' }, { label: 'Matching headings', to: '/practice/reading?focus=headings' }, { label: 'True / False / Not Given', to: '/practice/reading?focus=tfng' }, { label: 'Fill the gaps', to: '/practice/reading?focus=completion' }] },
  { name: 'Listening', meta: '4 parts · 30 min', tasks: [{ label: 'Part 1: form', to: '/practice/listening?part=1' }, { label: 'Part 2: talk', to: '/practice/listening?part=2' }, { label: 'Part 3: discussion', to: '/practice/listening?part=3' }, { label: 'Part 4: lecture', to: '/practice/listening?part=4' }] },
  { name: 'Writing', meta: '2 tasks · 60 min', tasks: [{ label: 'Task 1: describe a chart' }, { label: 'Task 2: essay', to: '/practice/writing' }] },
  { name: 'Speaking', meta: '3 parts · 11–14 min', tasks: [{ label: 'Part 1: interview', to: '/practice/speaking?mode=part1' }, { label: 'Part 2: long turn', to: '/practice/speaking?mode=part2' }, { label: 'Part 3: discussion', to: '/practice/speaking?mode=part3' }, { label: 'Full test', to: '/practice/speaking?mode=full' }] },
]

export default function Practice() {
  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-[26px] font-bold">Practice</h1>
        <span className="rounded-xl bg-mint px-3 py-1.5 text-sm font-semibold text-brand">IELTS Academic</span>
      </header>

      <Link to="/practice/mock" className="flex items-center gap-4 rounded-2xl bg-brand p-4 text-white">
        <span className="flex size-12 flex-none items-center justify-center rounded-xl bg-white/15 text-lg font-bold">4/4</span>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold">Full mock test</span>
          <span className="block text-[13px] text-mint">Listening, Reading, Writing and Speaking in exam order, with an overall band.</span>
        </span>
      </Link>

      {sections.map((s) => (
        <section key={s.name} className="flex flex-col gap-3 border-b border-line pb-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-semibold">{s.name}</h2>
            <p className="text-[13px] text-muted">{s.meta}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {s.tasks.map((t) =>
              t.to ? (
                <Link key={t.label} to={t.to} className="rounded-xl border-2 border-brand bg-mint px-3.5 py-2 text-sm font-semibold text-brand-dark">
                  {t.label}
                </Link>
              ) : (
                <span key={t.label} className="rounded-xl border border-line px-3.5 py-2 text-sm font-medium text-muted" title={t.phase ? `Coming in phase ${t.phase}` : 'Coming later'}>
                  {t.label}
                </span>
              ),
            )}
          </div>
          {s.tasks.some((t) => !t.to) && (
            <p className="text-xs text-muted">
              {s.tasks.every((t) => !t.to) ? `Coming in phase ${s.tasks[0].phase}` : `${s.tasks.filter((t) => !t.to).map((t) => t.label.split(':')[0]).join(', ')} coming later`}
            </p>
          )}
        </section>
      ))}
    </div>
  )
}
