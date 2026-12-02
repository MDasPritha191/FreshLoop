import { AlertTriangle, CheckCircle2, Loader2, ShoppingCart } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import type { InventoryBatch, PaymentMethod, Product, Shop } from '../../types/database'
import { formatBdt, formatProductSpec, getDaysUntilExpiry, getSellableBatchesFEFO } from './halkhataUtils'

interface QuickSalePanelProps {
  shop: Shop
  products: Product[]
  batches: InventoryBatch[]
  onSaleRecorded: () => Promise<void>
}

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bkash', label: 'bKash' },
  { value: 'nagad', label: 'Nagad' },
  { value: 'card', label: 'Card' },
  { value: 'due', label: 'Customer Due' },
]

function getUnitChoices(storedUnit: string): string[] {
  if (storedUnit === 'kg') return ['kg', 'g']
  if (storedUnit === 'liter') return ['liter', 'ml']
  return [storedUnit]
}

function toStoredQuantity(inputQty: number, saleUnit: string, storedUnit: string): number {
  if (storedUnit === 'kg' && saleUnit === 'g') {
    return Number((inputQty / 1000).toFixed(3))
  }
  if (storedUnit === 'liter' && saleUnit === 'ml') {
    return Number((inputQty / 1000).toFixed(3))
  }
  return inputQty
}

/**
 * Mobile-friendly Quick Sale form backed by the atomic record_halkhata_sale RPC.
 * Enforces FEFO recommendation, displays stored unit clearly, and blocks expired batches.
 */
export function QuickSalePanel({
  shop,
  products,
  batches,
  onSaleRecorded,
}: QuickSalePanelProps) {
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id ?? '')
  const [selectedBatchId, setSelectedBatchId] = useState<string>('') // '' = FEFO auto-select
  const [saleUnitOverride, setSaleUnitOverride] = useState<string>('')
  const [quantity, setQuantity] = useState('1')
  const [unitPrice, setUnitPrice] = useState(() => {
    const first = products[0]
    if (!first) return ''
    const fefo = getSellableBatchesFEFO(batches, first.id)[0]
    return String(fefo?.selling_price_per_unit ?? first.default_selling_price)
  })
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [customerNote, setCustomerNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const activeProductId =
    products.some((p) => p.id === selectedProductId) ? selectedProductId : (products[0]?.id ?? '')
  const activeProduct = products.find((p) => p.id === activeProductId) ?? null
  const storedUnit = activeProduct?.unit ?? 'units'
  const unitChoices = getUnitChoices(storedUnit)
  const activeSaleUnit = unitChoices.includes(saleUnitOverride) ? saleUnitOverride : storedUnit

  const validBatches = activeProduct ? getSellableBatchesFEFO(batches, activeProduct.id) : []
  const fefoBatch = validBatches[0] ?? null
  const chosenBatch =
    selectedBatchId === ''
      ? fefoBatch
      : (validBatches.find((b) => b.id === selectedBatchId) ?? fefoBatch)

  const expiredHiddenCount = activeProduct
    ? batches.filter(
        (b) =>
          b.product_id === activeProduct.id &&
          b.physical_quantity > 0 &&
          (b.status === 'expired' || getDaysUntilExpiry(b.expiry_date) < 0),
      ).length
    : 0

  const isBypassingFefo = Boolean(
    selectedBatchId !== '' &&
      chosenBatch &&
      fefoBatch &&
      chosenBatch.id !== fefoBatch.id &&
      chosenBatch.expiry_date > fefoBatch.expiry_date,
  )

  const handleProductChange = (nextProductId: string) => {
    setSelectedProductId(nextProductId)
    setSelectedBatchId('')
    setSaleUnitOverride('')
    setQuantity('1')
    setError(null)
    setSuccessMsg(null)
    const prod = products.find((p) => p.id === nextProductId)
    const nextFefo = getSellableBatchesFEFO(batches, nextProductId)[0]
    setUnitPrice(String(nextFefo?.selling_price_per_unit ?? prod?.default_selling_price ?? ''))
  }

  const handleBatchChange = (nextBatchId: string) => {
    setSelectedBatchId(nextBatchId)
    setError(null)
    const target =
      nextBatchId === '' ? fefoBatch : validBatches.find((b) => b.id === nextBatchId)
    if (target) {
      setUnitPrice(String(target.selling_price_per_unit))
    }
  }

  const handleSaleUnitChange = (nextUnit: string) => {
    setSaleUnitOverride(nextUnit)
    if (nextUnit === 'g' || nextUnit === 'ml') {
      setQuantity('500')
    } else {
      setQuantity('1')
    }
  }

  const rawQty = Number(quantity) || 0
  const storedQtyToDeduct = toStoredQuantity(rawQty, activeSaleUnit, storedUnit)
  const parsedUnitPrice = Number(unitPrice) || 0
  const previewTotal = storedQtyToDeduct * parsedUnitPrice

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !activeProduct || !chosenBatch) return

    setError(null)
    setSuccessMsg(null)

    if (!Number.isFinite(rawQty) || rawQty <= 0 || storedQtyToDeduct <= 0) {
      setError('Enter a valid quantity greater than 0.')
      return
    }
    if (storedQtyToDeduct > Number(chosenBatch.available_quantity)) {
      setError(
        `Only ${chosenBatch.available_quantity} ${storedUnit} available in batch ${chosenBatch.batch_code}.`,
      )
      return
    }
    if (!Number.isFinite(parsedUnitPrice) || parsedUnitPrice < 0) {
      setError('Enter a valid unit price in BDT (৳).')
      return
    }

    const autoUnitNote =
      activeSaleUnit !== storedUnit
        ? `Sold ${rawQty} ${activeSaleUnit} (${storedQtyToDeduct} ${storedUnit})`
        : ''
    const combinedNote = [autoUnitNote, customerNote.trim()].filter(Boolean).join(' · ') || null

    setSubmitting(true)
    try {
      const { error: rpcError } = await supabase.rpc('record_halkhata_sale', {
        p_shop_id: shop.id,
        p_product_id: activeProduct.id,
        p_batch_id: selectedBatchId === '' ? null : chosenBatch.id,
        p_quantity: storedQtyToDeduct,
        p_unit_price: parsedUnitPrice,
        p_payment_method: paymentMethod,
        p_customer_note: combinedNote,
      })

      if (rpcError) {
        setError(rpcError.message)
        return
      }

      const soldDisplay =
        activeSaleUnit !== storedUnit
          ? `${rawQty} ${activeSaleUnit} (${storedQtyToDeduct} ${storedUnit})`
          : `${storedQtyToDeduct} ${storedUnit}`

      setSuccessMsg(
        `Recorded sale: ${soldDisplay} of ${activeProduct.name} (${formatBdt(
          storedQtyToDeduct * parsedUnitPrice,
        )}) via ${paymentMethod.toUpperCase()} from ${chosenBatch.batch_code}.`,
      )
      setQuantity(activeSaleUnit === 'g' || activeSaleUnit === 'ml' ? '500' : '1')
      setCustomerNote('')
      setSelectedBatchId('')
      await onSaleRecorded()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex items-center gap-2.5">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <ShoppingCart className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-lg font-bold text-slate-900">Quick Sale (Hal-Khata Entry)</h2>
          <p className="text-xs text-slate-500">
            Recommends earliest expiring valid stock (FEFO) and blocks expired batches.
          </p>
        </div>
      </div>

      {products.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
          Add a product and stock batch in the Stock &amp; Batches tab before recording a sale.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>{successMsg}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="saleProduct" className="block text-sm font-medium text-slate-700">
                Product
              </label>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {activeProduct ? formatProductSpec(activeProduct) : storedUnit}
              </span>
            </div>
            <select
              id="saleProduct"
              value={activeProductId}
              onChange={(e) => handleProductChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
            >
              {products.map((prod) => {
                const avail = getSellableBatchesFEFO(batches, prod.id).reduce(
                  (sum, b) => sum + Number(b.available_quantity),
                  0,
                )
                return (
                  <option key={prod.id} value={prod.id}>
                    {prod.name} — {avail} {prod.unit} available
                  </option>
                )
              })}
            </select>
          </div>

          <div>
            <label htmlFor="saleBatch" className="block text-sm font-medium text-slate-700">
              Batch (FEFO Recommended)
            </label>
            {validBatches.length === 0 ? (
              <div className="mt-1 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                No valid non-expired stock available for this product.
                {expiredHiddenCount > 0 &&
                  ` (${expiredHiddenCount} expired batch(es) blocked from sale.)`}
              </div>
            ) : (
              <>
                <select
                  id="saleBatch"
                  value={selectedBatchId}
                  onChange={(e) => handleBatchChange(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                >
                  {fefoBatch && (
                    <option value="">
                      FEFO Auto-Select: {fefoBatch.batch_code} (Exp {fefoBatch.expiry_date} ·{' '}
                      {fefoBatch.available_quantity} {storedUnit} avail)
                    </option>
                  )}
                  {validBatches.map((batch) => (
                    <option key={batch.id} value={batch.id}>
                      {batch.batch_code} · Exp {batch.expiry_date} · {batch.available_quantity}{' '}
                      {storedUnit} avail · {formatBdt(Number(batch.selling_price_per_unit))}/
                      {storedUnit}
                    </option>
                  ))}
                </select>
                {expiredHiddenCount > 0 && (
                  <p className="mt-1 text-[11px] text-rose-700">
                    {expiredHiddenCount} expired batch(es) hidden and blocked from sale.
                  </p>
                )}
              </>
            )}
          </div>

          {isBypassingFefo && fefoBatch && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong>FEFO Reminder:</strong> Batch{' '}
                <code className="font-mono font-semibold">{fefoBatch.batch_code}</code> expires
                earlier (<strong>{fefoBatch.expiry_date}</strong>). Selling older valid stock first
                helps prevent waste.
              </span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="saleQty" className="block text-sm font-medium text-slate-700">
                  Quantity
                </label>
                {unitChoices.length > 1 && (
                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                    {unitChoices.map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => handleSaleUnitChange(u)}
                        className={`rounded-md px-2 py-0.5 font-semibold ${
                          activeSaleUnit === u
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-1 flex overflow-hidden rounded-xl border border-slate-300 focus-within:border-emerald-600">
                <input
                  id="saleQty"
                  type="number"
                  required
                  min="0.001"
                  step="0.001"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm focus:outline-none"
                />
                <span className="flex items-center border-l border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
                  {activeSaleUnit}
                </span>
              </div>

              {activeSaleUnit !== storedUnit && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Deducts <strong>{storedQtyToDeduct} {storedUnit}</strong> from stored stock
                </p>
              )}
            </div>

            <div>
              <label htmlFor="saleUnitPrice" className="block text-sm font-medium text-slate-700">
                Selling Price (৳ per {storedUnit})
              </label>
              <div className="mt-1 flex overflow-hidden rounded-xl border border-slate-300 focus-within:border-emerald-600">
                <span className="flex items-center border-r border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
                  ৳
                </span>
                <input
                  id="saleUnitPrice"
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm focus:outline-none"
                />
                <span className="flex items-center border-l border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-500">
                  / {storedUnit}
                </span>
              </div>
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-700">Payment Method</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {PAYMENT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPaymentMethod(opt.value)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    paymentMethod === opt.value
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="saleNote" className="block text-sm font-medium text-slate-700">
              Customer Note {paymentMethod === 'due' ? '(Recommended for Due / Baki)' : '(Optional)'}
            </label>
            <input
              id="saleNote"
              type="text"
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder="e.g., Karim Bhai - 017XXXXXXXX"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center">
            <div>
              <span className="text-xs text-slate-500">
                Sale Total ({storedQtyToDeduct} {storedUnit})
              </span>
              <p className="text-2xl font-bold text-slate-900">{formatBdt(previewTotal)}</p>
            </div>
            <button
              type="submit"
              disabled={submitting || !chosenBatch}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Complete Hal-Khata Sale
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
