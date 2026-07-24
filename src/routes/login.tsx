import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Mail, UtensilsCrossed } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { authClient } from '#/auth/auth-client'
import ParaglideLocaleSwitcher from '#/components/LocaleSwitcher'
import { getSessionUser } from '#/data/restaurants.functions'
import { m } from '#/paraglide/messages'

export const Route = createFileRoute('/login')({
  beforeLoad: async () => {
    const user = await getSessionUser()
    if (user) throw redirect({ to: '/dashboard' })
  },
  component: LoginPage,
})

function LoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    if (step === 'email') {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: 'sign-in',
      })
      setBusy(false)
      if (result.error) return setError(result.error.message ?? m.unable_send_code())
      setStep('code')
      return
    }
    const result = await authClient.signIn.emailOtp({ email, otp: code })
    setBusy(false)
    if (result.error) return setError(result.error.message ?? m.invalid_code())
    await navigate({ to: '/dashboard' })
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f5ef] px-5 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-between">
          <a href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-500">
            <ArrowLeft size={16} /> {m.back_home()}
          </a>
          <ParaglideLocaleSwitcher />
        </div>
        <div className="rounded-3xl border border-black/5 bg-white p-8 shadow-xl shadow-black/5">
          <div className="grid size-12 place-items-center rounded-2xl bg-brand text-white">
            <UtensilsCrossed size={22} />
          </div>
          <h1 className="mt-7 font-display text-3xl font-bold">
            {step === 'email' ? m.welcome_jiko() : m.check_inbox()}
          </h1>
          <p className="mt-2 text-sm leading-6 text-neutral-500">
            {step === 'email'
              ? m.login_intro()
              : m.code_sent({ email })}
          </p>
          <form onSubmit={submit} className="mt-7 space-y-4">
            {step === 'email' ? (
              <label className="block">
                <span className="mb-2 block text-sm font-semibold">{m.email_address()}</span>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3.5 text-neutral-400" size={18} />
                  <input
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@restaurant.com"
                    className="h-12 w-full rounded-xl border border-neutral-200 pl-11 pr-4 outline-none focus:border-brand focus:ring-3 focus:ring-brand/10"
                  />
                </div>
              </label>
            ) : (
              <label className="block">
                <span className="mb-2 block text-sm font-semibold">{m.login_code()}</span>
                <input
                  inputMode="numeric"
                  required
                  autoFocus
                  maxLength={6}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="h-14 w-full rounded-xl border border-neutral-200 text-center text-2xl font-bold tracking-[.5em] outline-none focus:border-brand focus:ring-3 focus:ring-brand/10"
                />
              </label>
            )}
            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <button
              disabled={busy}
              className="h-12 w-full rounded-xl bg-brand font-bold text-white transition hover:bg-brand-dark disabled:opacity-60"
            >
              {busy ? m.please_wait() : step === 'email' ? m.email_me_code() : m.sign_in()}
            </button>
            {step === 'code' && (
              <button type="button" onClick={() => setStep('email')} className="w-full text-sm font-semibold text-neutral-500">
                {m.different_email()}
              </button>
            )}
          </form>
        </div>
      </div>
    </main>
  )
}
