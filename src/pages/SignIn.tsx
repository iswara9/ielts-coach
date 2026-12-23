import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'

export default function SignIn() {
  const { session, sendMagicLink } = useAuth()
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  if (session) return <Navigate to="/" replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setState('sending')
    setError(null)
    const err = await sendMagicLink(email.trim())
    if (err) {
      setError(err)
      setState('idle')
    } else {
      setState('sent')
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Link to="/settings" className="text-sm font-semibold text-brand">← Settings</Link>
      <h1 className="text-[26px] font-bold">Sign in</h1>
      <p className="text-[15px] text-muted">
        We email you a sign-in link. Use the same email on your laptop and phone, and your progress stays in sync.
      </p>

      {state === 'sent' ? (
        <div role="status" className="rounded-2xl bg-mint p-5 text-brand-dark">
          <p className="font-semibold">Check your email</p>
          <p className="mt-1 text-sm">Open the link from {email} on this device to finish signing in.</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <label htmlFor="email" className="text-sm font-semibold">Email</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 rounded-xl border border-[#D0D5DD] px-4 text-base focus:outline-2 focus:outline-brand"
          />
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <button
            type="submit"
            disabled={state === 'sending'}
            className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-60"
          >
            {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
          </button>
        </form>
      )}
    </div>
  )
}
