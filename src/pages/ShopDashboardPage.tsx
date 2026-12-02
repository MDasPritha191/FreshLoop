import { AlertTriangle, Store } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { ThresholdSettingsCard } from '../features/expiry-risk/ThresholdSettingsCard'
import { HalKhataWorkspace } from '../features/halkhata/HalKhataWorkspace'
import { ShopOnboarding } from '../features/shop/ShopOnboarding'

/**
 * Shopkeeper Dashboard: handles initial shop creation and the live Digital Hal-Khata + Risk Radar workspace.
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
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Store className="h-6 w-6" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{shop.name}</h1>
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

      <HalKhataWorkspace
        shop={shop}
        onShopUpdated={refreshAccountData}
        settingsSlot={
          <ThresholdSettingsCard
            key={`${shop.id}-${shop.critical_threshold_days}-${shop.warning_threshold_days}`}
            shop={shop}
            onSaved={refreshAccountData}
          />
        }
      />
    </div>
  )
}
