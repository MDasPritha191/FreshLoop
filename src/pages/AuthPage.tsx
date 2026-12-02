import { AlertCircle, Loader2, LogOut, RefreshCw } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import { SupabaseConfigBanner } from '../components/common/SupabaseConfigBanner'
import { useAuth } from '../context/useAuth'
import { AuthForm } from '../features/auth/AuthForm'
import { getDefaultRouteForRole } from '../lib/roleRoutes'

/**
 * Sign In / Registration route. Redirects authenticated users to their role dashboard.
 */
export function AuthPage({ initialMode = 'signin' }: { initialMode?: 'signin' | 'signup' }) {
  const { loading, user, profile, authError, refreshAccountData, signOut } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          Signing you in...
        </div>
      </div>
    )
  }

  if (user && profile) {
    return <Navigate to={getDefaultRouteForRole(profile.role)} replace />
  }

  if (user && !profile) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-amber-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
          <div>
            <h1 className="text-lg font-bold text-slate-900">Profile Setup Needed</h1>
            <p className="mt-1 text-sm text-slate-600">
              You are authenticated as <strong>{user.email}</strong>, but your profile could not
              be loaded from <code className="rounded bg-slate-100 px-1 text-xs">public.profiles</code>.
            </p>
            {authError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {authError}
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void refreshAccountData()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="py-2">
      <SupabaseConfigBanner />
      <AuthForm key={initialMode} initialMode={initialMode} />
    </div>
  )
}
