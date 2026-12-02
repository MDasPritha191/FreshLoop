import { AlertTriangle, Banknote, ChevronDown, ChevronUp, PackageCheck, Receipt } from 'lucide-react'
import type { InventoryBatch, SalesTransaction } from '../../types/database'
import { formatBdt, getDaysUntilExpiry, getLocalTodayIso } from './halkhataUtils'

export type SummaryCardKey = 'today_sales' | 'today_entries' | 'stock_value' | 'expiring_soon'

interface LedgerSummaryCardsProps {
  sales: SalesTransaction[]
  batches: InventoryBatch[]
  warningThresholdDays: number
  activeDetail: SummaryCardKey | null
  onToggleDetail: (key: SummaryCardKey) => void
}

/**
 * Interactive Hal-Khata summary cards. Clicking any card opens its live breakdown below.
 */
export function LedgerSummaryCards({
  sales,
  batches,
  warningThresholdDays,
  activeDetail,
  onToggleDetail,
}: LedgerSummaryCardsProps) {
  const todayIso = getLocalTodayIso()

  const todaysSales = sales.filter((sale) => {
    const d = new Date(sale.created_at)
    const localIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`
    return localIso === todayIso
  })

  const todaysRevenue = todaysSales.reduce((sum, s) => sum + Number(s.total_amount), 0)

  const activeValidBatches = batches.filter(
    (b) => b.status === 'active' && getDaysUntilExpiry(b.expiry_date) >= 0 && b.physical_quantity > 0,
  )

  const activeStockValue = activeValidBatches.reduce(
    (sum, b) => sum + Number(b.available_quantity) * Number(b.selling_price_per_unit),
    0,
  )

  const expiringSoonCount = activeValidBatches.filter(
    (b) => getDaysUntilExpiry(b.expiry_date) <= warningThresholdDays,
  ).length

  const expiredWithStockCount = batches.filter(
    (b) => (b.status === 'expired' || getDaysUntilExpiry(b.expiry_date) < 0) && b.physical_quantity > 0,
  ).length

  const cards: {
    key: SummaryCardKey
    label: string
    value: string
    sub: string
    icon: typeof Banknote
    accent: string
  }[] = [
    {
      key: 'today_sales',
      label: "Today's Sales",
      value: formatBdt(todaysRevenue),
      sub: 'Click for payment & item breakdown',
      icon: Banknote,
      accent: 'bg-emerald-50 text-emerald-700',
    },
    {
      key: 'today_entries',
      label: "Today's Entries",
      value: String(todaysSales.length),
      sub: `${sales.length} total · Click to view list`,
      icon: Receipt,
      accent: 'bg-sky-50 text-sky-700',
    },
    {
      key: 'stock_value',
      label: 'Available Stock Value',
      value: formatBdt(activeStockValue),
      sub: `${activeValidBatches.length} batches · Click for details`,
      icon: PackageCheck,
      accent: 'bg-violet-50 text-violet-700',
    },
    {
      key: 'expiring_soon',
      label: 'Expiring Soon',
      value: String(expiringSoonCount),
      sub:
        expiredWithStockCount > 0
          ? `Within ${warningThresholdDays}d · ${expiredWithStockCount} expired locked`
          : `Within ${warningThresholdDays}d · Click for details`,
      icon: AlertTriangle,
      accent:
        expiringSoonCount > 0 || expiredWithStockCount > 0
          ? 'bg-amber-50 text-amber-700'
          : 'bg-slate-100 text-slate-600',
    },
  ]

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon
        const isOpen = activeDetail === card.key
        return (
          <button
            key={card.key}
            type="button"
            onClick={() => onToggleDetail(card.key)}
            aria-expanded={isOpen}
            className={`rounded-2xl border bg-white p-4 text-left shadow-xs transition-all hover:border-emerald-300 ${
              isOpen ? 'border-emerald-600 ring-2 ring-emerald-600/20' : 'border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">{card.label}</span>
              <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${card.accent}`}>
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="text-2xl font-bold text-slate-900">{card.value}</p>
              {isOpen ? (
                <ChevronUp className="h-4 w-4 text-emerald-700" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{card.sub}</p>
          </button>
        )
      })}
    </div>
  )
}
