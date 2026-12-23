import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowIcon, GearIcon } from '../components/Icons'
import { useAuth } from '../lib/auth'
import { syncEnabled } from '../lib/supabase'
import { useExplain, useSettings } from '../lib/settings'

type Ping = { ok: boolean; aiKeyConfigured: boolean } | null

export default function Home() {
  const { session } = useAuth()
  const explain = useExplain()
  const { dailyMinutes } = useSettings()
  const [ping, setPing] = useState<Ping | 'offline'>(null)

  useEffect(() => {
    fetch('/api/ping')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setPing)
      .catch(() => setPing('offline'))
  }, [])

  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-start justify-between">
        <div>
          <p className="text-sm text-muted">{today}</p>
          <h1 className="mt-1 text-[26px] leading-tight font-bold">Ready for {dailyMinutes} minutes?</h1>
        </div>
        <Link to="/settings" aria-label="Settings" className="flex size-11 items-center justify-center rounded-full text-ink hover:bg-mint">
          <GearIcon />
        </Link>
      </header>

      <section className="flex flex-col gap-3 rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">Today's suggested set</p>
        <div>
          <h2 className="text-[22px] font-bold">IELTS Writing Task 2</h2>
          <p className="mt-1 text-sm text-mint">
            {explain({
              en: 'Essay practice with AI feedback arrives in phase 3.',
              id: 'Latihan esai dengan umpan balik AI hadir di fase 3.',
            })}
          </p>
        </div>
        <Link to="/practice" className="inline-flex h-11 items-center gap-2 self-start rounded-xl bg-white px-4 text-[15px] font-semibold text-brand">
          Open Practice <ArrowIcon />
        </Link>
      </section>

      <section className="rounded-2xl border border-line">
        <h2 className="border-b border-line px-4 py-3 text-[15px] font-bold">Setup check</h2>
        <StatusRow
          label="App installed and running"
          ok
          detail="You are seeing this screen, so the app works."
        />
        <StatusRow
          label="Server reachable"
          ok={ping !== null && ping !== 'offline'}
          pending={ping === null}
          detail={ping === 'offline' ? 'Run "vercel dev" locally, or deploy to Vercel.' : 'The /api functions answer.'}
        />
        <StatusRow
          label="AI key set on the server"
          ok={ping !== null && ping !== 'offline' && ping.aiKeyConfigured}
          pending={ping === null}
          detail="ANTHROPIC_API_KEY in Vercel environment variables (never in the app code)."
        />
        <StatusRow
          label="Sync between laptop and phone"
          ok={syncEnabled && !!session}
          detail={
            !syncEnabled
              ? 'Add the Supabase URL and publishable key to .env.local.'
              : session
                ? `Signed in as ${session.user.email}`
                : 'Sign in from Settings to turn on sync.'
          }
          last
        />
      </section>
    </div>
  )
}

function StatusRow(props: { label: string; ok: boolean; pending?: boolean; detail: string; last?: boolean }) {
  const { label, ok, pending, detail, last } = props
  const color = pending ? 'bg-line text-muted' : ok ? 'bg-good text-white' : 'bg-warn text-white'
  return (
    <div className={`flex gap-3 px-4 py-3 ${last ? '' : 'border-b border-line'}`}>
      <span className={`mt-0.5 flex size-6 flex-none items-center justify-center rounded-full text-xs font-bold ${color}`} aria-hidden="true">
        {pending ? '…' : ok ? '✓' : '!'}
      </span>
      <div>
        <p className="text-[15px] font-medium">
          {label}
          <span className="sr-only">: {pending ? 'checking' : ok ? 'done' : 'not yet'}</span>
        </p>
        <p className="mt-0.5 text-[13px] text-muted">{detail}</p>
      </div>
    </div>
  )
}
