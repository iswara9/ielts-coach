import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { ExplainLangField, TargetBandField, TestDateField } from '../components/SettingFields'
import { useSettings } from '../lib/settings'
import { syncEnabled } from '../lib/supabase'

export default function Settings() {
  const { explainLang, dailyMinutes, targetBand, testDate, sync, syncError, update } = useSettings()
  const { session, signOut } = useAuth()

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center gap-2">
        <Link to="/" className="text-sm font-semibold text-brand">← Home</Link>
      </header>
      <h1 className="-mt-2 text-[26px] font-bold">Settings</h1>

      <section className="flex flex-col gap-2 border-b border-line pb-5">
        <h2 className="text-base font-semibold">Exam</h2>
        <div className="flex gap-2">
          <span className="rounded-xl border-2 border-brand bg-mint px-4 py-2 text-sm font-semibold text-brand-dark">IELTS Academic</span>
          <span className="rounded-xl border border-line px-4 py-2 text-sm font-medium text-muted">TOEFL (later)</span>
        </div>
      </section>

      <section className="border-b border-line pb-5">
        <TargetBandField value={targetBand} onChange={(v) => update({ targetBand: v })} />
      </section>

      <section className="border-b border-line pb-5">
        <TestDateField value={testDate} onChange={(v) => update({ testDate: v })} />
      </section>

      <section className="border-b border-line pb-5">
        <ExplainLangField value={explainLang} onChange={(v) => update({ explainLang: v })} />
      </section>

      <section className="flex flex-col gap-2 border-b border-line pb-5">
        <label htmlFor="minutes" className="text-base font-semibold">Daily goal</label>
        <div className="flex items-center gap-3">
          <input
            id="minutes"
            type="range"
            min={10}
            max={60}
            step={5}
            value={dailyMinutes}
            onChange={(e) => update({ dailyMinutes: Number(e.target.value) })}
            className="flex-1 accent-brand"
          />
          <span className="w-16 text-right text-sm font-semibold">{dailyMinutes} min</span>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Account and sync</h2>
        {!syncEnabled && (
          <p className="text-[13px] text-muted">Sync is off: add the Supabase keys to .env.local (see README, step 4).</p>
        )}
        {syncEnabled && session && (
          <>
            <div className="flex items-center justify-between">
              <p className="text-sm">Signed in as <strong>{session.user.email}</strong></p>
              <button type="button" onClick={signOut} className="h-10 rounded-xl border border-line px-4 text-sm font-semibold">
                Sign out
              </button>
            </div>
            <p role="status" className={`text-[13px] ${sync === 'error' ? 'text-bad' : 'text-muted'}`}>
              {sync === 'syncing' && 'Saving…'}
              {sync === 'saved' && '✓ Saved to your account. Your other devices pick it up when you open them.'}
              {sync === 'error' && (syncError ?? 'Could not save. It will retry when you next open the app.')}
            </p>
          </>
        )}
        {syncEnabled && !session && (
          <Link to="/sign-in" className="flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-semibold text-white">
            Sign in to sync laptop and phone
          </Link>
        )}
      </section>
    </div>
  )
}
