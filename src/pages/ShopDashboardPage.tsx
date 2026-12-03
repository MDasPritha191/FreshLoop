import { AlertTriangle } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { ThresholdSettingsCard } from '../features/expiry-risk/ThresholdSettingsCard'
import { HalKhataWorkspace } from '../features/halkhata/HalKhataWorkspace'
import { ShopOnboarding } from '../features/shop/ShopOnboarding'

/**
 * Seller Workspace Page: onboarding if store isn't registered yet, otherwise full Seller Studio.
 */
export function ShopDashboardPage() {
  const { shopMembership, refreshAccountData } = useAuth()
  const shop = shopMembership?.shop ?? null

  if (!shop) {
    return <ShopOnboarding />
  }

  return (
    <div className="space-y-5">
      {shop.status !== 'active' && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
          <span>
            Your store status is currently <strong>{shop.status.replace('_', ' ')}</strong>. An
            admin review is active.
          </span>
        </div>
      )}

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
