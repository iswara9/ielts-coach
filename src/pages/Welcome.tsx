import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ExplainLangField, TargetBandField, TestDateField } from '../components/SettingFields'
import { useAuth } from '../lib/auth'
import { useSettings } from '../lib/settings'
import { syncEnabled } from '../lib/supabase'

/** First-time setup. Shown once per account; a device that signs in to a set-up account skips it. */
export default function Welcome() {
  const settings = useSettings()
  const { session } = useAuth()
  const [band, setBand] = useState(settings.targetBand)
  const [date, setDate] = useState(settings.testDate)
  const [lang, setLang] = useState(settings.explainLang)

  if (!settings.ready) return <LoadingSettings />
  if (settings.setupDone) return <Navigate to="/" replace />

  function finish(e: FormEvent) {
    e.preventDefault()
    settings.update({ targetBand: band, testDate: date, explainLang: lang, setupDone: true })
  }

  return (
    <main className="mx-auto w-full max-w-lg px-5 pt-10 pb-12">
      <p className="text-sm font-bold text-brand">IELTS Coach</p>
      <h1 className="mt-2 text-[26px] leading-tight font-bold">Welcome! Let's set your goal.</h1>
      <p className="mt-2 text-[15px] text-muted">Three quick questions. You can change any of them later in Settings.</p>

      {syncEnabled && !session && (
        <div className="mt-5 rounded-2xl bg-mint p-4 text-brand-dark">
          <p className="text-sm">
            Already set up on your laptop or phone?{' '}
            <Link to="/sign-in" className="font-semibold underline">Sign in first</Link> and your settings come with you.
          </p>
        </div>
      )}

      <form onSubmit={finish} className="mt-6 flex flex-col gap-6">
        <TargetBandField value={band} onChange={setBand} />
        <TestDateField value={date} onChange={setDate} />
        <ExplainLangField value={lang} onChange={setLang} />
        <button type="submit" className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white">
          Start practising
        </button>
      </form>
    </main>
  )
}

export function LoadingSettings() {
  return (
    <p role="status" className="p-10 text-center text-sm text-muted">
      Loading your settings…
    </p>
  )
}
