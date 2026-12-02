import {
  AlertOctagon,
  BarChart3,
  HeartHandshake,
  Info,
  Scale,
  ShoppingBag,
  Store,
  Tag,
} from 'lucide-react'
import { formatBdt } from '../halkhata/halkhataUtils'
import type { ImpactMetrics } from './impactAnalytics'

interface ImpactSummaryViewProps {
  title: string
  subtitle: string
  metrics: ImpactMetrics
  networkCounts?: {
    activeShops: number
    verifiedFoodBanks: number
  }
}

/**
 * Shared Impact Analytics view strictly separating Section A (Verified Actuals)
 * from Section B (Clearly Labeled Waste-Prevention Estimates).
 */
export function ImpactSummaryView({
  title,
  subtitle,
  metrics,
  networkCounts,
}: ImpactSummaryViewProps) {
  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <BarChart3 className="h-3.5 w-3.5" />
              SDG 12.3 (Waste Reduction) &amp; SDG 2.1 (Zero Hunger)
            </div>
            <h2 className="mt-2.5 text-xl font-bold text-slate-900">{title}</h2>
            <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">{subtitle}</p>
          </div>

          {networkCounts && (
            <div className="flex flex-wrap gap-2">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                <Store className="h-4 w-4 text-emerald-700" />
                <span>
                  <strong className="text-slate-900">{networkCounts.activeShops}</strong> Active
                  Shops
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                <HeartHandshake className="h-4 w-4 text-emerald-700" />
                <span>
                  <strong className="text-slate-900">{networkCounts.verifiedFoodBanks}</strong>{' '}
                  Verified Food Banks
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Section A — Verified Actuals */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold tracking-wide text-slate-800 uppercase">
            Section A — Verified Actuals (100% Confirmed Database Records)
          </h3>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
            Completed pickups &amp; sales only
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Discounted Deals Rescued</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Tag className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {metrics.discountedUnitsRescued} units
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Customer Saved: <strong className="text-emerald-700">{formatBdt(metrics.customerMoneySavedBdt)}</strong>
            </p>
            <p className="text-[11px] text-slate-500">
              Recovery Revenue: {formatBdt(metrics.shopRecoveryRevenueBdt)} (
              {metrics.discountedOrdersCompletedCount} picked up)
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Surplus Food Donated</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <HeartHandshake className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {metrics.donatedUnitsCollected} units
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Est. Retail Value:{' '}
              <strong className="text-teal-700">{formatBdt(metrics.donatedRetailValueBdt)}</strong>
            </p>
            <p className="text-[11px] text-slate-500">
              {metrics.donationCollectionsCount} verified food bank collection(s)
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Regular Hal-Khata Sales</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <ShoppingBag className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {formatBdt(metrics.regularRevenueBdt)}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              <strong>{metrics.regularUnitsSold}</strong> regular units sold
            </p>
            <p className="text-[11px] text-slate-500">
              {metrics.regularSalesCount} ledger transaction(s)
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Confirmed Expired Write-Offs</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
                <AlertOctagon className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {metrics.expiredWriteOffUnits} units
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Cost Loss:{' '}
              <strong className="text-rose-700">{formatBdt(metrics.expiredWriteOffCostBdt)}</strong>
            </p>
            <p className="text-[11px] text-slate-500">
              {metrics.expiredWriteOffCount} write-off entry/entries logged honestly
            </p>
          </div>
        </div>
      </section>

      {/* Section B — Estimated Waste Prevented */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold tracking-wide text-slate-800 uppercase">
            Section B — Estimated Waste Prevented (Clearly Labeled Estimate)
          </h3>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
            Weight Estimate Only
          </span>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 shadow-xs">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <Scale className="h-6 w-6" />
              </span>
              <div>
                <p className="text-xs font-semibold text-amber-900 uppercase">
                  Estimated Food Prevented From Waste
                </p>
                <p className="mt-1 text-3xl font-bold text-slate-900">
                  ~{metrics.estimatedWastePreventedKg} kg
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-amber-200 bg-white px-3.5 py-2.5">
                <span className="text-slate-500">Via Discount Pickups</span>
                <p className="mt-0.5 font-bold text-emerald-700">
                  ~{metrics.estimatedDiscountKg} kg
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-white px-3.5 py-2.5">
                <span className="text-slate-500">Via Food Donations</span>
                <p className="mt-0.5 font-bold text-teal-700">~{metrics.estimatedDonatedKg} kg</p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-white p-3 text-xs text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p>
              <strong>Transparent Methodology:</strong> Estimated kg prevented is a conservative
              projection derived solely from confirmed discount pickups (<code>picked_up</code>) and
              verified food bank collections (<code>collected</code>)—never from uncollected listings
              or pending requests. Exact units (<code>kg</code>, <code>g</code>, <code>liter</code>,{' '}
              <code>ml</code>, or recorded pack size) are converted directly; unmeasured packs/pieces
              use a conservative <code>0.35 kg</code> average.
            </p>
          </div>
        </div>
      </section>

      {/* Channel Comparison Breakdown */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">
            Inventory Outcome Comparison ({metrics.totalTrackedUnits} total units)
          </h3>
          <span className="text-xs text-slate-500">
            Regular Sales vs. Discount Rescues vs. Donations vs. Expired Write-Offs
          </span>
        </div>

        {metrics.totalTrackedUnits === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No completed sales, discount pickups, donations, or write-offs recorded yet.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Stacked Overview Bar */}
            <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
              {metrics.channelBreakdown.map((item) =>
                item.sharePct > 0 ? (
                  <div
                    key={item.key}
                    style={{ width: `${item.sharePct}%` }}
                    className={`${item.barColorClass} transition-all`}
                    title={`${item.label}: ${item.sharePct}%`}
                  />
                ) : null,
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {metrics.channelBreakdown.map((item) => (
                <div
                  key={item.key}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{item.label}</span>
                    <span className="font-bold text-slate-700">{item.sharePct}%</span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      style={{ width: `${item.sharePct}%` }}
                      className={`h-full rounded-full ${item.barColorClass}`}
                    />
                  </div>
                  <p className="mt-2 text-slate-600">
                    <strong>{item.units} units</strong> · {item.amountLabel}:{' '}
                    <strong>{formatBdt(item.amountBdt)}</strong>
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
