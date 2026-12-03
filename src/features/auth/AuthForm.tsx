import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  HeartHandshake,
  Loader2,
  ShoppingBag,
  Sprout,
  Store,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import type { PublicSignupRole } from '../../types/database'

const ROLE_OPTIONS: {
  value: PublicSignupRole
  title: string
  description: string
  icon: typeof Store
}[] = [
  {
    value: 'customer',
    title: 'Customer',
    description: 'Shop discounted products and save money.',
    icon: ShoppingBag,
  },
  {
    value: 'shopkeeper',
    title: 'Seller',
    description: 'Manage inventory, sell products, and donate surplus stock.',
    icon: Store,
  },
  {
    value: 'food_bank',
    title: 'Organization',
    description: 'Discover and claim available surplus food donations.',
    icon: HeartHandshake,
  },
]

/**
 * Minimal Login + Two-Step Registration experience styled in FreshLoop's Warm Coral palette.
 */
export function AuthForm({ initialMode = 'signin' }: { initialMode?: 'signin' | 'signup' }) {
  const { isConfigured, signIn, signUp } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode)
  const [step, setStep] = useState<1 | 2>(1)

  const [role, setRole] = useState<PublicSignupRole>('customer')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [area, setArea] = useState('')
  const [address, setAddress] = useState('')
  const [storeName, setStoreName] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [registrationNumber, setRegistrationNumber] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const switchMode = (nextMode: 'signin' | 'signup') => {
    setMode(nextMode)
    setStep(1)
    setError(null)
    setSuccessMsg(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccessMsg(null)

    if (!isConfigured) {
      setError('Supabase environment variables are missing.')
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
          setError('Please enter your name.')
          return
        }
        if (role === 'shopkeeper' && storeName.trim().length < 2) {
          setError('Please enter your Store Name.')
          return
        }
        if (role === 'food_bank' && organizationName.trim().length < 2) {
          setError('Please enter your Organization Name.')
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
          address,
          storeName,
          organizationName,
          registrationNumber,
          role,
        })

        if (result.error) {
          setError(result.error)
        } else if (result.needsEmailConfirmation) {
          setSuccessMsg(
            'Account created! Check your email inbox and confirm your address before signing in.',
          )
          setMode('signin')
          setStep(1)
        }
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xs sm:p-8">
      {/* Brand Header */}
      <div className="flex items-center gap-2.5">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E85040] text-white">
          <Sprout className="h-5 w-5" />
        </span>
        <span className="text-lg font-bold tracking-tight text-[#1C2434]">FreshLoop</span>
      </div>

      <h1 className="mt-5 text-2xl font-bold text-[#1C2434]">
        {mode === 'signin'
          ? 'Welcome back'
          : step === 1
            ? 'Create your account'
            : `Set up your ${ROLE_OPTIONS.find((r) => r.value === role)?.title} account`}
      </h1>
      <p className="mt-1 text-sm text-[#687181]">
        {mode === 'signin'
          ? 'Sign in with your email and password to continue.'
          : step === 1
            ? 'Step 1 of 2 · Choose how you will use FreshLoop.'
            : 'Step 2 of 2 · Enter your account details.'}
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#E85040]/20 bg-[#FDECE7] px-4 py-3 text-sm text-[#1C2434]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#E85040]" />
          <span>{successMsg}</span>
        </div>
      )}

      {mode === 'signin' ? (
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="authEmail" className="block text-sm font-medium text-[#1C2434]">
              Email
            </label>
            <input
              id="authEmail"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm text-[#1C2434] focus:border-[#E85040] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="authPassword" className="block text-sm font-medium text-[#1C2434]">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="authPassword"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] py-2.5 pr-11 pl-3.5 text-sm text-[#1C2434] focus:border-[#E85040] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Log In
          </button>

          <p className="pt-2 text-center text-sm text-[#687181]">
            New to FreshLoop?{' '}
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className="font-semibold text-[#E85040] hover:text-[#C63D30] hover:underline"
            >
              Create Account
            </button>
          </p>
        </form>
      ) : step === 1 ? (
        <div className="mt-6 space-y-4">
          <div className="space-y-2.5">
            {ROLE_OPTIONS.map((option) => {
              const Icon = option.icon
              const selected = role === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setRole(option.value)}
                  className={`flex w-full items-start gap-3.5 rounded-xl border p-4 text-left transition-all ${
                    selected
                      ? 'border-[#E85040] bg-[#FDECE7]/50 ring-1 ring-[#E85040]'
                      : 'border-[#E5E7EB] bg-white hover:border-[#687181]/40'
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      selected ? 'bg-[#E85040] text-white' : 'bg-[#F8F9FC] text-[#687181]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1C2434]">{option.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#687181]">
                      {option.description}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => setStep(2)}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30]"
          >
            Continue
            <ArrowRight className="h-4 w-4" />
          </button>

          <p className="pt-1 text-center text-sm text-[#687181]">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="font-semibold text-[#E85040] hover:text-[#C63D30] hover:underline"
            >
              Sign In
            </button>
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <button
            type="button"
            onClick={() => {
              setStep(1)
              setError(null)
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#687181] hover:text-[#1C2434]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Change account type
          </button>

          {role === 'shopkeeper' && (
            <div>
              <label htmlFor="storeName" className="block text-sm font-medium text-[#1C2434]">
                Store Name
              </label>
              <input
                id="storeName"
                type="text"
                required
                minLength={2}
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="e.g., Mayer Doa Departmental Store"
                className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
              />
            </div>
          )}

          {role === 'food_bank' && (
            <div>
              <label htmlFor="orgNameReg" className="block text-sm font-medium text-[#1C2434]">
                Organization Name
              </label>
              <input
                id="orgNameReg"
                type="text"
                required
                minLength={2}
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                placeholder="e.g., Bidyanondo Community Kitchen"
                className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="fullName" className="block text-sm font-medium text-[#1C2434]">
              {role === 'food_bank' ? 'Representative Name' : 'Full Name'}
            </label>
            <input
              id="fullName"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Rahim Uddin"
              className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
            />
          </div>

          {role !== 'customer' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="regPhone" className="block text-sm font-medium text-[#1C2434]">
                    Phone
                  </label>
                  <input
                    id="regPhone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="regArea" className="block text-sm font-medium text-[#1C2434]">
                    Area
                  </label>
                  <input
                    id="regArea"
                    type="text"
                    required
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="e.g., Dhanmondi, Dhaka"
                    className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="regAddress" className="block text-sm font-medium text-[#1C2434]">
                  Address
                </label>
                <input
                  id="regAddress"
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House, Road, Block"
                  className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
                />
              </div>

              {role === 'food_bank' && (
                <div>
                  <label htmlFor="regNgoId" className="block text-sm font-medium text-[#1C2434]">
                    Registration ID (Optional)
                  </label>
                  <input
                    id="regNgoId"
                    type="text"
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    placeholder="e.g., NGOAB-1234"
                    className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
                  />
                </div>
              )}
            </>
          )}

          <div>
            <label htmlFor="regEmail" className="block text-sm font-medium text-[#1C2434]">
              Email
            </label>
            <input
              id="regEmail"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="regPassword" className="block text-sm font-medium text-[#1C2434]">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="regPassword"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] py-2.5 pr-11 pl-3.5 text-sm focus:border-[#E85040] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Account
          </button>
        </form>
      )}
    </div>
  )
}
