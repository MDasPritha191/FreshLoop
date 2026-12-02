import { AlertTriangle, CheckCircle2, Clock, Loader2, Save, Store } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../context/useAuth'
import { ShopOnboarding } from '../features/shop/ShopOnboarding'
import { supabase } from '../lib/supabase'
import type { Shop } from '../types/database'

interface ShopThresholdFormProps {
  shop: Shop
  onSaved: () => Promise<void>
}

function ShopThresholdForm({ shop, onSaved }: ShopThresholdFormProps) {
  const [criticalDays, setCriticalDays] = useState(shop.critical_threshold_days)
  const [warningDays, setWarningDays] = useState(shop.warning_threshold_days)
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const handleUpdateThresholds = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return

    setSaveMessage(null)
    setSaveError(null)

    if (warningDays < criticalDays) {
      setSaveError('Warning threshold must be greater than or equal to critical threshold.')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase
        .from('shops')
        .update({
          critical_threshold_days: criticalDays,
          warning_threshold_days: warningDays,
        })
        .eq('id', shop.id)

      if (error) {
        setSaveError(error.message)
      } else {
        setSaveMessage('Expiry reminder thresholds saved to PostgreSQL.')
        await onSaved()
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={handleUpdateThresholds}
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
    >
      <div className="flex items-center gap-2">
        <Clock className="h-5 w-5 text-emerald-700" />
        <h2 className="text-lg font-semibold text-slate-900">Expiry Reminder Thresholds</h2>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        These thresholds trigger inventory alerts only and are not food-safety guarantees. Physical
        inspection is always required, and expired items are never listable.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="editCritical" className="block text-sm font-medium text-slate-700">
            Critical Alert (days)
          </label>
          <input
            id="editCritical"
            type="number"
            min={0}
            max={30}
            value={criticalDays}
            onChange={(e) => setCriticalDays(Number(e.target.value))}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="editWarning" className="block text-sm font-medium text-slate-700">
            Warning Alert (days)
          </label>
          <input
            id="editWarning"
            type="number"
            min={0}
            max={60}
            value={warningDays}
            onChange={(e) => setWarningDays(Number(e.target.value))}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      {saveError && <p className="mt-3 text-sm text-rose-700">{saveError}</p>}
      {saveMessage && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          {saveMessage}
        </p>
      )}

      <button
        type="submit"
        disabled={saving}
        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
      >
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Save Thresholds
      </button>
    </form>
  )
}

/**
 * Shopkeeper Dashboard: handles initial shop creation, shop settings, and Stage 3-7 readiness.
 */
export function ShopDashboardPage() {
  const { profile, shopMembership, refreshAccountData } = useAuth()
  const shop = shopMembership?.shop ?? null

  if (!shop) {
    return <ShopOnboarding />
  }

  const statusStyles: Record<string, string> = {
    active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    under_review: 'bg-amber-50 text-amber-800 border-amber-200',
    suspended: 'bg-rose-50 text-rose-800 border-rose-200',
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Store className="h-6 w-6" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900">{shop.name}</h1>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    statusStyles[shop.status] ?? 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {shop.status.replace('_', ' ')}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 capitalize">
                  Role: {shopMembership?.member_role}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {shop.area} · {shop.address} · {shop.phone}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Signed in as {profile?.full_name || profile?.email}
              </p>
            </div>
          </div>
        </div>

        {shop.status !== 'active' && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              Your shop status is currently <strong>{shop.status.replace('_', ' ')}</strong>. An
              admin review is active.
            </span>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ShopThresholdForm
          key={`${shop.id}-${shop.critical_threshold_days}-${shop.warning_threshold_days}`}
          shop={shop}
          onSaved={refreshAccountData}
        />

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">Next Modules for Your Shop</h2>
          <p className="mt-1 text-sm text-slate-600">
            Your shop record is now stored in Supabase PostgreSQL with Row Level Security.
          </p>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-700">
            <li className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <strong>Stage 3:</strong> Digital Hal-Khata (products, batches, physical vs. reserved
              stock, counter sales)
            </li>
            <li className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <strong>Stage 4:</strong> Live Expiry Risk Detection using your thresholds above
            </li>
            <li className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <strong>Stages 5–7:</strong> Discount Marketplace listings, Food Bank approvals &amp;
              Honest Impact Analytics
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}
