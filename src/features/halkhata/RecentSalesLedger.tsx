import { Receipt } from 'lucide-react'
import type { InventoryBatch, PaymentMethod, Product, SalesTransaction } from '../../types/database'
import { formatBdt, formatProductSpec } from './halkhataUtils'

interface RecentSalesLedgerProps {
  sales: SalesTransaction[]
  products: Product[]
  batches: InventoryBatch[]
}

const PAYMENT_STYLES: Record<PaymentMethod, string> = {
  cash: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  bkash: 'bg-pink-50 text-pink-700 border-pink-200',
  nagad: 'bg-orange-50 text-orange-700 border-orange-200',
  card: 'bg-sky-50 text-sky-700 border-sky-200',
  due: 'bg-amber-50 text-amber-800 border-amber-200',
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bkash: 'bKash',
  nagad: 'Nagad',
  card: 'Card',
  due: 'Customer Due',
}

/**
 * Displays live recorded Hal-Khata sales transactions with batch codes and payment badges.
 */
export function RecentSalesLedger({ sales, products, batches }: RecentSalesLedgerProps) {
  const productMap = new Map(products.map((p) => [p.id, p]))
  const batchMap = new Map(batches.map((b) => [b.id, b]))

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Receipt className="h-5 w-5 text-emerald-700" />
          <h2 className="text-lg font-semibold text-slate-900">Recent Hal-Khata Ledger</h2>
        </div>
        <span className="text-xs font-medium text-slate-500">{sales.length} entries</span>
      </div>

      {sales.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
          No sales recorded yet. Use Quick Sale to log your first transaction.
        </p>
      ) : (
        <div className="mt-4 space-y-2.5">
          {sales.map((sale) => {
            const product = productMap.get(sale.product_id)
            const batch = batchMap.get(sale.batch_id)
            return (
              <div
                key={sale.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {product?.name ?? 'Product'}
                    </span>
                    {product && (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        {formatProductSpec(product)}
                      </span>
                    )}
                    <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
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
                    Qty: <strong>{Number(sale.quantity_sold)}</strong> {product?.unit ?? 'units'} ×{' '}
                    {formatBdt(Number(sale.unit_price))}
                    {sale.customer_note ? ` · Note: ${sale.customer_note}` : ''}
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-base font-bold text-slate-900">
                    {formatBdt(Number(sale.total_amount))}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {new Date(sale.created_at).toLocaleString('en-BD', {
                      dateStyle: 'medium',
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
