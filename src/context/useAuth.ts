import { useContext } from 'react'
import { AuthContext, type AuthContextValue } from './authStore'

/**
 * Hook to access current Supabase session, profile, and role organization state.
 */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider')
  }
  return ctx
}
