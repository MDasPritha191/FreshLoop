import { Loader2, ShieldAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { getDefaultRouteForRole } from '../../lib/roleRoutes'
import type { UserRole } from '../../types/database'

interface ProtectedRouteProps {
  allowedRoles?: UserRole[]
  children: ReactNode
}

/**
 * Restricts access to authenticated users and optionally specific FreshLoop roles.
 */
export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { loading, user, profile, authError } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          Loading your account...
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/auth" replace />
  }

  if (authError && !profile) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        <p className="font-semibold">Unable to load user profile</p>
        <p className="mt-1">{authError}</p>
      </div>
    )
  }

  if (allowedRoles && profile && !allowedRoles.includes(profile.role)) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2 text-amber-700">
          <ShieldAlert className="h-5 w-5" />
          <h1 className="text-lg font-bold text-slate-900">Access Restricted</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">
          You are signed in as <span className="font-semibold">{profile.role}</span>, which does
          not have permission to open this page.
        </p>
        <Link
          to={getDefaultRouteForRole(profile.role)}
          className="mt-4 inline-flex rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Go to My Dashboard
        </Link>
      </div>
    )
  }

  return <>{children}</>
}
