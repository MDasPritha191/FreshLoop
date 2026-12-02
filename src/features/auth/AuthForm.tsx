import { CheckCircle2, HeartHandshake, Loader2, ShoppingBag, Store } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import type { PublicSignupRole } from '../../types/database'

const ROLE_OPTIONS: {
  value: PublicSignupRole
  label: string
  hint: string
  icon: typeof Store
}[] = [
  {
    value: 'customer',
    label: 'Customer',
    hint: 'Browse & reserve discounted groceries',
    icon: ShoppingBag,
  },
  {
    value: 'shopkeeper',
    label: 'Grocery Shopkeeper',
    hint: 'Manage Digital Hal-Khata & shop stock',
    icon: Store,
  },
  {
    value: 'food_bank',
    label: 'Food Bank',
    hint: 'Apply for verified surplus donations',
    icon: HeartHandshake,
  },
]

/**
 * Handles Supabase Email/Password Sign In and public Sign Up.
 * Admin role is intentionally excluded from public registration.
 */
export function AuthForm({ initialMode = 'signin' }: { initialMode?: 'signin' | 'signup' }) {
  const { isConfigured, signIn, signUp } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [area, setArea] = useState('')
  const [role, setRole] = useState<PublicSignupRole>('customer')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccessMsg(null)

    if (!isConfigured) {
      setError('Please add your Supabase Project URL and Anon key in .env.local first.')
      return
    }

    setSubmitting(true)
    try {
      if (mode === 'signin') {
        const result = await signIn(email, password)
        if (result.error) {
          setError(result.error)
        }
      } else {
        if (fullName.trim().length < 2) {
          setError('Please enter your full name.')
          return
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters long.')
          return
        }

        const result = await signUp({
          email,
          password,
          fullName,
          phone,
          area,
          role,
        })

        if (result.error) {
          setError(result.error)
        } else if (result.needsEmailConfirmation) {
          setSuccessMsg(
            'Account created! Please check your email inbox and click the confirmation link before signing in.',
          )
          setMode('signin')
        }
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="flex rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('signin')
            setError(null)
            setSuccessMsg(null)
          }}
          className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-colors ${
            mode === 'signin'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup')
            setError(null)
            setSuccessMsg(null)
          }}
          className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-colors ${
            mode === 'signup'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Create Account
        </button>
      </div>

      <h1 className="mt-6 text-2xl font-bold text-slate-900">
        {mode === 'signin' ? 'Welcome back to FreshLoop' : 'Join FreshLoop Bangladesh'}
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        {mode === 'signin'
          ? 'Sign in with your registered email and password.'
          : 'Choose your role to get started. Admin accounts are assigned securely by database administrators only.'}
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {mode === 'signup' && (
          <>
            <div>
              <label className="block text-sm font-medium text-slate-700">Account Role</label>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {ROLE_OPTIONS.map((option) => {
                  const Icon = option.icon
                  const selected = role === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setRole(option.value)}
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 ${selected ? 'text-emerald-700' : 'text-slate-500'}`}
                      />
                      <span className="mt-2 text-xs font-semibold text-slate-900">
                        {option.label}
                      </span>
                      <span className="mt-0.5 text-[11px] leading-tight text-slate-500">
                        {option.hint}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label htmlFor="fullName" className="block text-sm font-medium text-slate-700">
                Full Name
              </label>
              <input
                id="fullName"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Rahim Uddin"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-slate-700">
                  Phone (Optional)
                </label>
                <input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="area" className="block text-sm font-medium text-slate-700">
                  Area / Neighborhood
                </label>
                <input
                  id="area"
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g., Dhanmondi, Dhaka"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>
          </>
        )}

        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">
            Email Address
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 6 characters"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {mode === 'signin' ? 'Sign In' : 'Create Account'}
        </button>
      </form>
    </div>
  )
}
