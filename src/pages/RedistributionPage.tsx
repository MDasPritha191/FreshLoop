import { CheckCircle2, Clock, HeartHandshake, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { FoodBankOnboarding } from '../features/redistribution/FoodBankOnboarding'
import { supabase } from '../lib/supabase'
import type { FoodBank } from '../types/database'

/**
 * Redistribution portal:
 * - Food bank accounts submit verification details and view pending/verified/rejected state.
 * - Other authenticated users can see verified food banks participating in FreshLoop.
 */
export function RedistributionPage() {
  const { user, profile, foodBank } = useAuth()
  const [verifiedBanks, setVerifiedBanks] = useState<FoodBank[]>([])
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null)

  useEffect(() => {
    const client = supabase
    if (!client || !user) return

    let active = true
    void client
      .from('food_banks')
      .select('*')
      .eq('verification_status', 'verified')
      .order('organization_name', { ascending: true })
      .then(({ data }) => {
        if (!active) return
        setVerifiedBanks((data as FoodBank[] | null) ?? [])
        setLoadedForUserId(user.id)
      })

    return () => {
      active = false
    }
  }, [user])

  const loadingBanks = Boolean(supabase && user && loadedForUserId !== user.id)

  if (profile?.role === 'food_bank') {
    if (!foodBank) {
      return <FoodBankOnboarding />
    }

    const statusConfig = {
      pending: {
        badge: 'Pending Admin Verification',
        classes: 'border-amber-200 bg-amber-50 text-amber-900',
        icon: Clock,
        message:
          'Your food bank details have been saved. An administrator must manually approve your organization before you can request surplus donations in Stage 6.',
      },
      verified: {
        badge: 'Verified Food Bank',
        classes: 'border-emerald-200 bg-emerald-50 text-emerald-900',
        icon: CheckCircle2,
        message:
          'Your organization is verified! Surplus batch browsing and donation pickup requests will unlock right here in Stage 6.',
      },
      rejected: {
        badge: 'Verification Rejected',
        classes: 'border-rose-200 bg-rose-50 text-rose-900',
        icon: XCircle,
        message: foodBank.rejection_reason
          ? `Reason from admin: ${foodBank.rejection_reason}`
          : 'Your application was rejected by an administrator.',
      },
    }[foodBank.verification_status]

    const StatusIcon = statusConfig.icon

    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">{foodBank.organization_name}</h1>
              <p className="mt-1 text-sm text-slate-600">
                {foodBank.area} · {foodBank.address}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Contact: {foodBank.contact_person} ({foodBank.phone})
                {foodBank.registration_number ? ` · Reg ID: ${foodBank.registration_number}` : ''}
              </p>
            </div>
          </div>

          <div className={`mt-5 rounded-xl border p-4 text-sm ${statusConfig.classes}`}>
            <div className="flex items-center gap-2 font-semibold">
              <StatusIcon className="h-4 w-4" />
              {statusConfig.badge}
            </div>
            <p className="mt-1.5">{statusConfig.message}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <HeartHandshake className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Food Redistribution Network</h1>
            <p className="text-sm text-slate-600">
              Only admin-verified food banks can request eligible non-expired surplus batches
              (module workflows arrive in Stage 6).
            </p>
          </div>
        </div>
        {!user && (
          <Link
            to="/auth"
            className="mt-4 inline-flex rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Sign In or Register as a Food Bank
          </Link>
        )}
      </div>

      {user && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">Verified Food Banks</h2>
          {loadingBanks ? (
            <p className="mt-3 text-sm text-slate-500">Loading verified food banks...</p>
          ) : verifiedBanks.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No verified food banks yet. Admins can approve pending applications in the Admin
              panel.
            </p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {verifiedBanks.map((bank) => (
                <div
                  key={bank.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{bank.organization_name}</span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                      Verified
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">{bank.area}</p>
                  <p className="text-xs text-slate-500">
                    {bank.contact_person} · {bank.phone}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
