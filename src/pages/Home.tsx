import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowIcon, GearIcon } from '../components/Icons'
import { useAuth } from '../lib/auth'
import { syncEnabled } from '../lib/supabase'
import { daysUntil } from '../lib/profile'
import { useExplain, useSettings } from '../lib/settings'
import { countDue } from '../lib/vocab'

// Mirrors AICheck in api/_lib/ai.ts (kept separate so no server code reaches the browser).
type AICheck =
  | { live: true; provider: string; model: string; ms: number }
  | { live: false; provider: string | null; model: string | null; error: string }
type Ping = { ok: boolean; ai: AICheck } | null

const PROVIDER_NAMES: Record<string, string> = { octa: 'OCTA', anthropic: 'Anthropic' }

export default function Home() {
  const { session } = useAuth()
  const explain = useExplain()
  const { dailyMinutes, targetBand, testDate, sync, syncError } = useSettings()
  const [ping, setPing] = useState<Ping | 'offline'>(null)
  const [due, setDue] = useState<number | null>(null)

  useEffect(() => {
    if (session) countDue().then(setDue)
  }, [session])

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
          {goalLine(targetBand, testDate) && <p className="mt-1 text-sm font-semibold text-brand">{goalLine(targetBand, testDate)}</p>}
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
              en: 'A 40-minute essay with AI feedback on all four criteria.',
              id: 'Esai 40 menit dengan umpan balik AI untuk keempat kriteria.',
            })}
          </p>
        </div>
        <Link to="/practice/writing" className="inline-flex h-11 items-center gap-2 self-start rounded-xl bg-white px-4 text-[15px] font-semibold text-brand">
          Start writing <ArrowIcon />
        </Link>
      </section>

      {!!due && (
        <Link to="/vocabulary" className="flex items-center justify-between rounded-2xl border-2 border-brand bg-mint px-4 py-3 text-brand-dark">
          <span className="text-[15px] font-semibold">
            {explain({ en: `${due} word${due === 1 ? '' : 's'} to review`, id: `${due} kosakata untuk diulang` })}
          </span>
          <ArrowIcon />
        </Link>
      )}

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
          label="AI answers"
          ok={ping !== null && ping !== 'offline' && ping.ai.live}
          pending={ping === null}
          detail={aiDetail(ping)}
        />
        <StatusRow
          label="Sync between laptop and phone"
          ok={syncEnabled && !!session && sync === 'saved'}
          pending={!!session && sync === 'syncing'}
          detail={
            !syncEnabled
              ? 'Add the Supabase URL and publishable key to .env.local.'
              : !session
                ? 'Sign in from Settings to turn on sync.'
                : sync === 'error'
                  ? (syncError ?? 'Signed in, but saving settings failed.')
                  : `Signed in as ${session.user.email}. Settings are saved to your account.`
          }
          last
        />
      </section>
    </div>
  )
}

function goalLine(band: number | null, date: string | null): string | null {
  const parts: string[] = []
  if (band !== null) parts.push(`Target band ${band.toFixed(1)}`)
  if (date) {
    const d = daysUntil(date)
    parts.push(d > 1 ? `${d} days to your test` : d === 1 ? 'Your test is tomorrow' : d === 0 ? 'Test day. Good luck!' : 'Test date passed: update it in Settings')
  }
  return parts.length ? parts.join(' · ') : null
}

function aiDetail(ping: Ping | 'offline'): string {
  if (ping === null) return 'Asking the AI for a one-word reply…'
  if (ping === 'offline') return 'Needs the server first: run "vercel dev" locally, or deploy to Vercel.'
  const { ai } = ping
  if (!ai.live) return ai.error
  const via = PROVIDER_NAMES[ai.provider] ?? ai.provider
  return `${ai.model} via ${via} replied in ${(ai.ms / 1000).toFixed(1)} s.`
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
