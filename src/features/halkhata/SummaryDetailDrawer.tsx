import { X } from 'lucide-react'
import type { InventoryBatch, PaymentMethod, Product, SalesTransaction } from '../../types/database'
import {
  formatBdt,
  formatProductSpec,
  getBatchRiskTier,
  getDaysUntilExpiry,
  getLocalTodayIso,
} from './halkhataUtils'
import type { SummaryCardKey } from './LedgerSummaryCards'

interface SummaryDetailDrawerProps {
  detailKey: SummaryCardKey
  sales: SalesTransaction[]
  products: Product[]
  batches: InventoryBatch[]
  criticalThresholdDays: number
  warningThresholdDays: number
  onClose: () => void
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bkash: 'bKash',
  nagad: 'Nagad',
  card: 'Card',
  due: 'Customer Due',
}

const PAYMENT_STYLES: Record<PaymentMethod, string> = {
  cash: 'bg-[#FDECE7]/60 text-[#E85040] border-[#E85040]/20',
  bkash: 'bg-pink-50 text-pink-700 border-pink-200',
  nagad: 'bg-orange-50 text-orange-700 border-orange-200',
  card: 'bg-sky-50 text-sky-700 border-sky-200',
  due: 'bg-amber-50 text-amber-800 border-amber-200',
}

/**
 * Live detail panel shown when clicking any Hal-Khata summary card.
 */
export function SummaryDetailDrawer({
  detailKey,
  sales,
  products,
  batches,
  criticalThresholdDays,
  warningThresholdDays,
  onClose,
}: SummaryDetailDrawerProps) {
  const productMap = new Map(products.map((p) => [p.id, p]))
  const batchMap = new Map(batches.map((b) => [b.id, b]))
  const todayIso = getLocalTodayIso()

  const todaysSales = sales.filter((sale) => {
    const d = new Date(sale.created_at)
    const localIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`
    return localIso === todayIso
  })

  if (detailKey === 'today_sales' || detailKey === 'today_entries') {
    const totalAmount = todaysSales.reduce((sum, s) => sum + Number(s.total_amount), 0)
    const byPayment = todaysSales.reduce<Record<string, number>>((acc, sale) => {
      acc[sale.payment_method] = (acc[sale.payment_method] ?? 0) + Number(sale.total_amount)
      return acc
    }, {})

    return (
      <div className="rounded-2xl border border-[#E85040]/20 bg-white p-5 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {detailKey === 'today_sales'
                ? `Today's Sales Breakdown (${formatBdt(totalAmount)})`
                : `Today's Hal-Khata Entries (${todaysSales.length})`}
            </h3>
            <p className="text-xs text-slate-500">
              Live database entries recorded on {todayIso} showing product, quantity &amp; unit,
              amount, and payment method.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close breakdown"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {todaysSales.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {(Object.keys(byPayment) as PaymentMethod[]).map((method) => (
              <span
                key={method}
                className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${PAYMENT_STYLES[method]}`}
              >
                {PAYMENT_LABELS[method]}: {formatBdt(byPayment[method])}
              </span>
            ))}
          </div>
        )}

        {todaysSales.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
            No sales recorded yet today.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {todaysSales.map((sale) => {
              const product = productMap.get(sale.product_id)
              const batch = batchMap.get(sale.batch_id)
              return (
                <div
                  key={sale.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {product?.name ?? 'Product'}
                      </span>
                      {product && (
                        <span className="rounded bg-[#FDECE7]/60 px-2 py-0.5 text-[11px] font-medium text-[#E85040]">
                          {formatProductSpec(product)}
                        </span>
                      )}
                      <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
                        {batch?.batch_code ?? 'Batch'}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          PAYMENT_STYLES[sale.payment_method]
                        }`}
                      >
                        {PAYMENT_LABELS[sale.payment_method]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Quantity: <strong>{Number(sale.quantity_sold)} {product?.unit ?? 'units'}</strong>{' '}
                      × {formatBdt(Number(sale.unit_price))} / {product?.unit ?? 'unit'}
                      {sale.customer_note ? ` · ${sale.customer_note}` : ''}
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-sm font-bold text-slate-900">
                      {formatBdt(Number(sale.total_amount))}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {new Date(sale.created_at).toLocaleTimeString('en-BD', {
                        timeStyle: 'short',
                      })}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  if (detailKey === 'stock_value') {
    const validBatches = batches.filter(
      (b) => b.status === 'active' && getDaysUntilExpiry(b.expiry_date) >= 0 && b.physical_quantity > 0,
    )

    return (
      <div className="rounded-2xl border border-violet-200 bg-white p-5 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Available Stock Value Details ({validBatches.length} active batches)
            </h3>
            <p className="text-xs text-slate-500">
              Shows each non-expired active batch, available quantity with unit, and selling value.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close breakdown"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {validBatches.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
            No active non-expired batches in stock.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {validBatches.map((batch) => {
              const product = productMap.get(batch.product_id)
              const stockValue =
                Number(batch.available_quantity) * Number(batch.selling_price_per_unit)
              return (
                <div
                  key={batch.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {product?.name ?? 'Product'}
                      </span>
                      {product && (
                        <span className="rounded bg-[#FDECE7]/60 px-2 py-0.5 text-[11px] font-medium text-[#E85040]">
                          {formatProductSpec(product)}
                        </span>
                      )}
                      <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
                        {batch.batch_code}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Available:{' '}
                      <strong>
                        {Number(batch.available_quantity)} {product?.unit ?? 'units'}
                      </strong>{' '}
                      (Reserved: {Number(batch.reserved_quantity)} {product?.unit ?? 'units'}) ·
                      Unit Price: {formatBdt(Number(batch.selling_price_per_unit))} · Exp:{' '}
                      {batch.expiry_date}
                    </p>
                  </div>
                  <p className="text-sm font-bold text-slate-900">{formatBdt(stockValue)}</p>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  // expiring_soon
  const alertBatches = batches.filter((b) => {
    if (b.physical_quantity <= 0 || b.status === 'depleted') return false
    const days = getDaysUntilExpiry(b.expiry_date)
    return days <= warningThresholdDays
  })

  return (
    <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Expiring Soon &amp; Expired Stock ({alertBatches.length})
          </h3>
          <p className="text-xs text-slate-500">
            Batches within {warningThresholdDays} days (or already expired and blocked). Reminder
            thresholds only — inspect physically before sale.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close breakdown"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {alertBatches.length === 0 ? (
        <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
          No batches are currently within your {warningThresholdDays}-day expiry warning window.
        </p>
      ) : (
        <div className="mt-4 space-y-2">
          {alertBatches.map((batch) => {
            const product = productMap.get(batch.product_id)
            const days = getDaysUntilExpiry(batch.expiry_date)
            const risk = getBatchRiskTier(batch, criticalThresholdDays, warningThresholdDays)
            return (
              <div
                key={batch.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {product?.name ?? 'Product'}
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
                      {batch.batch_code}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        risk === 'expired'
                          ? 'bg-rose-100 text-rose-800'
                          : risk === 'critical'
                            ? 'bg-orange-100 text-orange-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {risk === 'expired'
                        ? `Expired (${Math.abs(days)}d ago) · Blocked`
                        : days === 0
                          ? 'Expires Today'
                          : `${days} day(s) left`}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Remaining:{' '}
                    <strong>
                      {Number(batch.available_quantity)} {product?.unit ?? 'units'}
                    </strong>{' '}
                    · Expiry: {batch.expiry_date}
                  </p>
                </div>
                <p className="text-sm font-bold text-slate-900">
                  {formatBdt(Number(batch.available_quantity) * Number(batch.selling_price_per_unit))}
                </p>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
