import { Loader2, Lock, Save, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import type { InventoryBatch } from '../../types/database'

interface BatchEditInlineFormProps {
  batch: InventoryBatch
  unit: string
  onSaved: () => Promise<void>
  onCancel: () => void
}

/**
 * Inline editor for an existing inventory batch.
 * Every field is editable except expiry_date, which is permanently locked.
 */
export function BatchEditInlineForm({
  batch,
  unit,
  onSaved,
  onCancel,
}: BatchEditInlineFormProps) {
  const [batchCode, setBatchCode] = useState(batch.batch_code)
  const [physicalQuantity, setPhysicalQuantity] = useState(String(batch.physical_quantity))
  const [costPrice, setCostPrice] = useState(String(batch.cost_price_per_unit))
  const [sellingPrice, setSellingPrice] = useState(String(batch.selling_price_per_unit))
  const [purchasedDate, setPurchasedDate] = useState(batch.purchased_date)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return

    setError(null)
    const nextQty = Number(physicalQuantity)
    if (!Number.isFinite(nextQty) || nextQty < Number(batch.reserved_quantity)) {
      setError(
        `Physical quantity cannot be less than reserved quantity (${batch.reserved_quantity} ${unit}).`,
      )
      return
    }
    if (purchasedDate > batch.expiry_date) {
      setError(`Purchase date cannot be after the locked expiry date (${batch.expiry_date}).`)
      return
    }

    setSaving(true)
    try {
      const { error: updateError } = await supabase
        .from('inventory_batches')
        .update({
          batch_code: batchCode.trim(),
          physical_quantity: nextQty,
          cost_price_per_unit: Number(costPrice),
          selling_price_per_unit: Number(sellingPrice),
          purchased_date: purchasedDate,
        })
        .eq('id', batch.id)

      if (updateError) {
        setError(updateError.message)
        return
      }

      await onSaved()
      onCancel()
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="space-y-3 rounded-xl border border-emerald-300 bg-white p-3.5 text-xs shadow-xs"
    >
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-900">Edit Batch</span>
        <button
          type="button"
          onClick={onCancel}
          className="rounded p-1 text-slate-500 hover:bg-slate-100"
          aria-label="Cancel batch edit"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-rose-800">
          {error}
        </div>
      )}

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <label className="block font-medium text-slate-700">Batch Code</label>
          <input
            type="text"
            required
            value={batchCode}
            onChange={(e) => setBatchCode(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
          />
        </div>

        <div>
          <label className="block font-medium text-slate-700">
            Physical Qty ({unit}) {batch.reserved_quantity > 0 ? `(min ${batch.reserved_quantity})` : ''}
          </label>
          <input
            type="number"
            required
            min={Number(batch.reserved_quantity)}
            step="0.001"
            value={physicalQuantity}
            onChange={(e) => setPhysicalQuantity(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>

        <div>
          <label className="block font-medium text-slate-700">Cost Price (৳ / {unit})</label>
          <input
            type="number"
            required
            min={0}
            step="0.01"
            value={costPrice}
            onChange={(e) => setCostPrice(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>

        <div>
          <label className="block font-medium text-slate-700">Selling Price (৳ / {unit})</label>
          <input
            type="number"
            required
            min={0}
            step="0.01"
            value={sellingPrice}
            onChange={(e) => setSellingPrice(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>

        <div>
          <label className="block font-medium text-slate-700">Purchase Date</label>
          <input
            type="date"
            required
            max={batch.expiry_date}
            value={purchasedDate}
            onChange={(e) => setPurchasedDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>

        <div>
          <label className="flex items-center gap-1 font-medium text-slate-500">
            <Lock className="h-3 w-3 text-amber-600" />
            Expiry Date (Locked)
          </label>
          <input
            type="date"
            disabled
            value={batch.expiry_date}
            title="Expiry date cannot be changed after batch creation"
            className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs text-slate-500"
          />
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Batch
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
