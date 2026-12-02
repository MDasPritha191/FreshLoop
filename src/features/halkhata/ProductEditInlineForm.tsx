import { Loader2, Save, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import type { Category, Product } from '../../types/database'

const COUNT_UNIT_OPTIONS = ['pack', 'pcs', 'bottle', 'box', 'kg', 'g', 'liter', 'ml', 'dozen']
const MEASURE_UNIT_OPTIONS = ['ml', 'g', 'liter', 'kg', 'pcs']

interface ProductEditInlineFormProps {
  product: Product
  categories: Category[]
  onSaved: () => Promise<void>
  onCancel: () => void
}

/**
 * Inline editor for updating product details, pack/item size, stored unit, and prices.
 */
export function ProductEditInlineForm({
  product,
  categories,
  onSaved,
  onCancel,
}: ProductEditInlineFormProps) {
  const [name, setName] = useState(product.name)
  const [categoryId, setCategoryId] = useState(product.category_id)
  const [packageSize, setPackageSize] = useState(String(product.package_size ?? 1))
  const [packageUnit, setPackageUnit] = useState(product.package_unit || product.unit)
  const [unit, setUnit] = useState(product.unit)
  const [defaultSellingPrice, setDefaultSellingPrice] = useState(
    String(product.default_selling_price),
  )
  const [lowStockThreshold, setLowStockThreshold] = useState(String(product.low_stock_threshold))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return

    setError(null)
    const sizeNum = Number(packageSize)
    if (!Number.isFinite(sizeNum) || sizeNum <= 0) {
      setError('Pack / item size must be greater than 0.')
      return
    }

    setSaving(true)
    try {
      const { error: updateError } = await supabase
        .from('products')
        .update({
          name: name.trim(),
          category_id: categoryId,
          package_size: sizeNum,
          package_unit: packageUnit,
          unit,
          default_selling_price: Number(defaultSellingPrice),
          low_stock_threshold: Number(lowStockThreshold) || 0,
        })
        .eq('id', product.id)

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
      className="mt-3 space-y-3 rounded-xl border border-emerald-300 bg-slate-50 p-4 text-xs"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-900">Edit Product</span>
        <button
          type="button"
          onClick={onCancel}
          className="rounded p-1 text-slate-500 hover:bg-slate-200"
          aria-label="Cancel product edit"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="block font-medium text-slate-700">Product Name</label>
          <input
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          />
        </div>

        <div>
          <label className="block font-medium text-slate-700">Category</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-medium text-slate-700">Stored Count Unit</label>
          <select
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          >
            {COUNT_UNIT_OPTIONS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-medium text-slate-700">
            Pack / Item Size (per {unit})
          </label>
          <div className="mt-1 flex gap-1.5">
            <input
              type="number"
              required
              min="0.001"
              step="0.001"
              value={packageSize}
              onChange={(e) => setPackageSize(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            />
            <select
              value={packageUnit}
              onChange={(e) => setPackageUnit(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
            >
              {MEASURE_UNIT_OPTIONS.map((mu) => (
                <option key={mu} value={mu}>
                  {mu}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block font-medium text-slate-700">
            Default Selling Price (৳ / {unit})
          </label>
          <input
            type="number"
            required
            min={0}
            step="0.01"
            value={defaultSellingPrice}
            onChange={(e) => setDefaultSellingPrice(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          />
        </div>

        <div>
          <label className="block font-medium text-slate-700">
            Low Stock Alert At ({unit})
          </label>
          <input
            type="number"
            required
            min={0}
            step="0.01"
            value={lowStockThreshold}
            onChange={(e) => setLowStockThreshold(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          />
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Changes
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
