import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { listConversations, SCENARIOS, type Conversation, type ScenarioId } from '../lib/talk'

export default function Talk() {
  const { session } = useAuth()
  const [past, setPast] = useState<Conversation[] | null>(null)
  useEffect(() => {
    if (session) listConversations().then(setPast).catch(() => setPast([]))
  }, [session])

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[26px] font-bold">Talk</h1>
        <p className="mt-1 text-[15px] text-muted">Speak English out loud: everyday role-plays with the AI, and free drills for rhythm and sounds.</p>
      </div>

      <section className="grid gap-2 sm:grid-cols-2">
        <Link to="/talk/shadowing" className="rounded-2xl border-2 border-brand p-4 hover:bg-mint">
          <p className="text-[15px] font-semibold">Shadowing</p>
          <p className="mt-0.5 text-[13px] text-muted">Listen to a sentence, say it the same way, see which words came through. Free.</p>
        </Link>
        <Link to="/talk/sounds" className="rounded-2xl border-2 border-brand p-4 hover:bg-mint">
          <p className="text-[15px] font-semibold">Sounds</p>
          <p className="mt-0.5 text-[13px] text-muted">Minimal pairs like ship / sheep, think / sink, very / ferry. Hear the difference, then say it. Free.</p>
        </Link>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Role-plays</h2>
        <p className="-mt-1 text-[13px] text-muted">The AI plays the other person and speaks; you answer out loud. You get a tip when something could sound more natural. About Rp50 per turn.</p>
        {!session && <div className="rounded-2xl bg-mint p-4 text-sm text-brand-dark"><Link to="/sign-in" className="font-semibold underline">Sign in</Link> to use role-plays.</div>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(Object.entries(SCENARIOS) as [ScenarioId, (typeof SCENARIOS)[ScenarioId]][]).map(([id, s]) => (
            <Link key={id} to={`/talk/role/${id}`} className="rounded-xl border border-line p-3 hover:border-brand">
              <p className="text-sm font-semibold">{s.title}</p>
              <p className="mt-0.5 line-clamp-2 text-xs text-muted">You: {s.you}</p>
            </Link>
          ))}
        </div>
      </section>

      {past && past.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Recent conversations</h2>
          {past.map((c) => {
            const tips = (c.turns ?? []).filter((t) => t.tip).length
            return (
              <details key={c.id} className="rounded-xl border border-line">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3 text-sm">
                  <span className="font-medium">{SCENARIOS[c.scenario]?.title ?? c.scenario}</span>
                  <span className="text-xs text-muted">{new Date(c.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {(c.turns ?? []).filter((t) => t.role === 'you').length} turns · {tips} tip{tips === 1 ? '' : 's'}</span>
                </summary>
                <div className="flex flex-col gap-2 border-t border-line p-3 text-sm">
                  {(c.turns ?? []).map((t, i) => (
                    <div key={i}>
                      <p><span className="font-semibold text-brand">{t.role === 'you' ? 'You' : 'Them'}:</span> {t.text}</p>
                      {t.better && <p className="ml-4 text-[13px] text-muted">Better: <i>{t.better}</i></p>}
                    </div>
                  ))}
                </div>
              </details>
            )
          })}
        </section>
      )}
    </div>
  )
}
