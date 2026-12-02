import { KeyRound } from 'lucide-react'
import { useAuth } from '../../context/useAuth'

/**
 * Displays a helpful banner when .env.local still contains placeholder Supabase keys.
 */
export function SupabaseConfigBanner() {
  const { isConfigured } = useAuth()

  if (isConfigured) return null

  return (
    <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
      <div className="flex items-start gap-3">
        <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div className="space-y-1">
          <p className="font-semibold">Supabase Keys Needed in .env.local</p>
          <p className="text-amber-900">
            Open <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">.env.local</code>{' '}
            in your project folder, paste your Supabase Project URL and Publishable/Anon key, save
            the file, and restart <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">npm run dev</code>.
          </p>
        </div>
      </div>
    </div>
  )
}
