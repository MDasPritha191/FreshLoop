import {
  AlertCircle,
  CalendarClock,
  Loader2,
  PackagePlus,
  Pencil,
  Plus,
  Search,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import type { Category, InventoryBatch, Product, Shop } from '../../types/database'
import { BatchEditInlineForm } from './BatchEditInlineForm'
import { ProductEditInlineForm } from './ProductEditInlineForm'
import {
  addDaysToIso,
  formatBdt,
  formatProductSpec,
  getBatchRiskTier,
  getDaysUntilExpiry,
  getLocalTodayIso,
  type RiskTier,
} from './halkhataUtils'

interface ProductsAndBatchesPanelProps {
  shop: Shop
  categories: Category[]
  products: Product[]
  batches: InventoryBatch[]
  onDataChanged: () => Promise<void>
}

const COUNT_UNIT_OPTIONS = ['pack', 'pcs', 'bottle', 'box', 'kg', 'g', 'liter', 'ml', 'dozen']
const MEASURE_UNIT_OPTIONS = ['ml', 'g', 'liter', 'kg', 'pcs']

const RISK_STYLES: Record<RiskTier, string> = {
  expired: 'border-rose-200 bg-rose-50 text-rose-800',
  critical: 'border-orange-200 bg-orange-50 text-orange-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  fresh: 'border-emerald-200 bg-emerald-50 text-emerald-800',
}

/**
 * Manages Shop Products and incoming Inventory Batches with inline editing.
 * Product & batch details are editable; batch expiry_date is permanently locked after creation.
 */
export function ProductsAndBatchesPanel({
  shop,
  categories,
  products,
  batches,
  onDataChanged,
}: ProductsAndBatchesPanelProps) {
  const [activeForm, setActiveForm] = useState<'none' | 'product' | 'batch'>('none')
  const [editingProductId, setEditingProductId] = useState<string | null>(null)
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all')

  // New Product + Opening Stock state
  const todayIso = getLocalTodayIso()
  const [productName, setProductName] = useState('')
  const [productCategoryId, setProductCategoryId] = useState(categories[0]?.id ?? '')
  const [productUnit, setProductUnit] = useState('pack')
  const [packageSize, setPackageSize] = useState('50')
  const [packageUnit, setPackageUnit] = useState('ml')
  const [defaultPrice, setDefaultPrice] = useState('')
  const [lowStockThreshold, setLowStockThreshold] = useState('5')
  const [includeOpeningStock, setIncludeOpeningStock] = useState(true)
  const [openingQty, setOpeningQty] = useState('')
  const [openingCostPrice, setOpeningCostPrice] = useState('')
  const [openingPurchasedDate, setOpeningPurchasedDate] = useState(todayIso)
  const [openingExpiryDate, setOpeningExpiryDate] = useState(
    addDaysToIso(todayIso, categories[0]?.default_shelf_life_days ?? 7),
  )
  const [savingProduct, setSavingProduct] = useState(false)
  const [productError, setProductError] = useState<string | null>(null)

  // New Batch state (for existing products)
  const [batchProductId, setBatchProductId] = useState(products[0]?.id ?? '')
  const [batchQuantity, setBatchQuantity] = useState('')
  const [costPrice, setCostPrice] = useState('')
  const [sellingPrice, setSellingPrice] = useState('')
  const [purchasedDate, setPurchasedDate] = useState(todayIso)
  const [expiryDate, setExpiryDate] = useState(addDaysToIso(todayIso, 5))
  const [savingBatch, setSavingBatch] = useState(false)
  const [batchError, setBatchError] = useState<string | null>(null)

  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const selectedBatchProduct =
    products.find((p) => p.id === batchProductId) ?? products[0] ?? null
  const selectedBatchUnit = selectedBatchProduct?.unit ?? 'units'

  const handleProductCategoryChange = (nextCategoryId: string) => {
    setProductCategoryId(nextCategoryId)
    const cat = categoryMap.get(nextCategoryId)
    if (cat) {
      setOpeningExpiryDate(addDaysToIso(openingPurchasedDate, cat.default_shelf_life_days))
    }
  }

  const openBatchFormForProduct = (product: Product) => {
    const cat = categoryMap.get(product.category_id)
    const suggestedDays = cat?.default_shelf_life_days ?? 7
    const today = getLocalTodayIso()
    setBatchProductId(product.id)
    setSellingPrice(String(product.default_selling_price))
    setCostPrice('')
    setBatchQuantity('')
    setPurchasedDate(today)
    setExpiryDate(addDaysToIso(today, suggestedDays))
    setBatchError(null)
    setActiveForm('batch')
  }

  const handleBatchProductSelect = (nextProductId: string) => {
    setBatchProductId(nextProductId)
    const prod = products.find((p) => p.id === nextProductId)
    if (prod) {
      setSellingPrice(String(prod.default_selling_price))
      const cat = categoryMap.get(prod.category_id)
      if (cat) {
        setExpiryDate(addDaysToIso(purchasedDate, cat.default_shelf_life_days))
      }
    }
  }

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return

    const chosenCategoryId = productCategoryId || categories[0]?.id
    if (!chosenCategoryId) {
      setProductError('Categories are not loaded yet. Make sure Stage 3 SQL migrations ran.')
      return
    }

    const sizeNum = Number(packageSize)
    if (!Number.isFinite(sizeNum) || sizeNum <= 0) {
      setProductError('Pack / item size must be greater than 0.')
      return
    }

    if (includeOpeningStock) {
      const qtyNum = Number(openingQty)
      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        setProductError('Enter how many units/packs are stored (must be greater than 0).')
        return
      }
      if (openingExpiryDate < openingPurchasedDate) {
        setProductError('Expiry date cannot be earlier than purchase date.')
        return
      }
    }

    setProductError(null)
    setSavingProduct(true)
    try {
      const { data: insertedProduct, error: prodError } = await supabase
        .from('products')
        .insert({
          shop_id: shop.id,
          category_id: chosenCategoryId,
          name: productName.trim(),
          unit: productUnit,
          package_size: sizeNum,
          package_unit: packageUnit,
          default_selling_price: Number(defaultPrice),
          low_stock_threshold: Number(lowStockThreshold) || 5,
        })
        .select('*')
        .single<Product>()

      if (prodError || !insertedProduct) {
        setProductError(prodError?.message ?? 'Failed to save product.')
        return
      }

      if (includeOpeningStock) {
        const { error: openingBatchError } = await supabase.from('inventory_batches').insert({
          shop_id: shop.id,
          product_id: insertedProduct.id,
          batch_code: '',
          physical_quantity: Number(openingQty),
          cost_price_per_unit: Number(openingCostPrice) || 0,
          selling_price_per_unit: Number(defaultPrice),
          purchased_date: openingPurchasedDate,
          expiry_date: openingExpiryDate,
        })

        if (openingBatchError) {
          setProductError(
            `Product "${insertedProduct.name}" was saved, but opening stock failed: ${openingBatchError.message}. Click "Add Batch" on the product below to log stock.`,
          )
          await onDataChanged()
          return
        }
      }

      setProductName('')
      setDefaultPrice('')
      setLowStockThreshold('5')
      setOpeningQty('')
      setOpeningCostPrice('')
      setActiveForm('none')
      await onDataChanged()
    } finally {
      setSavingProduct(false)
    }
  }

  const handleCreateBatch = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return

    const targetProductId = batchProductId || products[0]?.id
    if (!targetProductId) {
      setBatchError('Please add a product first before logging a stock batch.')
      return
    }

    if (expiryDate < purchasedDate) {
      setBatchError('Expiry date cannot be earlier than purchase date.')
      return
    }

    setBatchError(null)
    setSavingBatch(true)
    try {
      const { error } = await supabase.from('inventory_batches').insert({
        shop_id: shop.id,
        product_id: targetProductId,
        batch_code: '',
        physical_quantity: Number(batchQuantity),
        cost_price_per_unit: Number(costPrice),
        selling_price_per_unit: Number(sellingPrice),
        purchased_date: purchasedDate,
        expiry_date: expiryDate,
      })

      if (error) {
        setBatchError(error.message)
        return
      }

      setBatchQuantity('')
      setCostPrice('')
      setActiveForm('none')
      await onDataChanged()
    } finally {
      setSavingBatch(false)
    }
  }

  const filteredProducts = products.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
    const matchesCat =
      selectedCategoryFilter === 'all' || p.category_id === selectedCategoryFilter
    return matchesSearch && matchesCat
  })

  return (
    <div className="space-y-5">
      {/* Action Bar + Disclaimer */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
        <div className="flex items-start gap-2 text-xs text-slate-600">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Expiry badges use your shop&apos;s reminder thresholds (Critical:{' '}
            <strong>{shop.critical_threshold_days}d</strong>, Warning:{' '}
            <strong>{shop.warning_threshold_days}d</strong>). Dates are inventory reminders, not
            food-safety guarantees, and batch expiry dates are locked after entry.
          </span>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setProductError(null)
              if (!productCategoryId && categories[0]) setProductCategoryId(categories[0].id)
              setActiveForm((prev) => (prev === 'product' ? 'none' : 'product'))
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            <Plus className="h-4 w-4" />
            Add Product &amp; Stock
          </button>
          <button
            type="button"
            disabled={products.length === 0}
            onClick={() => {
              if (activeForm === 'batch') {
                setActiveForm('none')
              } else if (products[0]) {
                openBatchFormForProduct(products[0])
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PackagePlus className="h-4 w-4" />
            Add Stock Batch
          </button>
        </div>
      </div>

      {/* Add Product (+ Optional Opening Stock Batch) Form */}
      {activeForm === 'product' && (
        <form
          onSubmit={handleCreateProduct}
          className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs"
        >
          <h3 className="text-base font-semibold text-slate-900">
            New Grocery Product &amp; Opening Stock
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Example: <strong>Milk Pack</strong> · Pack size <strong>50 ml</strong> per{' '}
            <strong>pack</strong> · <strong>70 pack</strong> stored with expiry date.
          </p>

          {productError && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {productError}
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="prodName" className="block text-xs font-medium text-slate-700">
                Product Name
              </label>
              <input
                id="prodName"
                type="text"
                required
                minLength={2}
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g., Pran Milk Mini Pack"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="prodCat" className="block text-xs font-medium text-slate-700">
                Category
              </label>
              <select
                id="prodCat"
                value={productCategoryId || categories[0]?.id || ''}
                onChange={(e) => handleProductCategoryChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prodUnit" className="block text-xs font-medium text-slate-700">
                Stored Count Unit (how you count stock)
              </label>
              <select
                id="prodUnit"
                value={productUnit}
                onChange={(e) => setProductUnit(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {COUNT_UNIT_OPTIONS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pkgSize" className="block text-xs font-medium text-slate-700">
                Pack / Item Size (per {productUnit})
              </label>
              <div className="mt-1 flex gap-1.5">
                <input
                  id="pkgSize"
                  type="number"
                  required
                  min="0.001"
                  step="0.001"
                  value={packageSize}
                  onChange={(e) => setPackageSize(e.target.value)}
                  placeholder="50"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  aria-label="Pack size unit"
                  value={packageUnit}
                  onChange={(e) => setPackageUnit(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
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
              <label htmlFor="prodPrice" className="block text-xs font-medium text-slate-700">
                Selling Price (৳ per {productUnit})
              </label>
              <input
                id="prodPrice"
                type="number"
                required
                min={0}
                step="0.01"
                value={defaultPrice}
                onChange={(e) => setDefaultPrice(e.target.value)}
                placeholder="e.g., 15"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="prodLowStock" className="block text-xs font-medium text-slate-700">
                Low Stock Alert At ({productUnit})
              </label>
              <input
                id="prodLowStock"
                type="number"
                required
                min={0}
                step="0.01"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={includeOpeningStock}
                onChange={(e) => setIncludeOpeningStock(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Record Opening Stock &amp; Expiry Date Now
            </label>

            {includeOpeningStock && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor="openQty" className="block text-xs font-medium text-slate-700">
                    How Many {productUnit} Stored?
                  </label>
                  <div className="mt-1 flex overflow-hidden rounded-xl border border-slate-300 bg-white">
                    <input
                      id="openQty"
                      type="number"
                      required={includeOpeningStock}
                      min="0.001"
                      step="0.001"
                      value={openingQty}
                      onChange={(e) => setOpeningQty(e.target.value)}
                      placeholder="e.g., 70"
                      className="w-full px-3 py-2 text-sm focus:outline-none"
                    />
                    <span className="flex items-center border-l border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700">
                      {productUnit}
                    </span>
                  </div>
                </div>

                <div>
                  <label htmlFor="openCost" className="block text-xs font-medium text-slate-700">
                    Cost Price (৳ per {productUnit})
                  </label>
                  <input
                    id="openCost"
                    type="number"
                    required={includeOpeningStock}
                    min={0}
                    step="0.01"
                    value={openingCostPrice}
                    onChange={(e) => setOpeningCostPrice(e.target.value)}
                    placeholder="e.g., 12"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="openPurchase" className="block text-xs font-medium text-slate-700">
                    Purchase Date
                  </label>
                  <input
                    id="openPurchase"
                    type="date"
                    required={includeOpeningStock}
                    value={openingPurchasedDate}
                    onChange={(e) => setOpeningPurchasedDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="openExpiry" className="block text-xs font-medium text-slate-700">
                    Expiry Date (Locked after save)
                  </label>
                  <input
                    id="openExpiry"
                    type="date"
                    required={includeOpeningStock}
                    min={openingPurchasedDate}
                    value={openingExpiryDate}
                    onChange={(e) => setOpeningExpiryDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={savingProduct}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {savingProduct && <Loader2 className="h-4 w-4 animate-spin" />}
              {includeOpeningStock ? 'Save Product & Opening Stock' : 'Save Product'}
            </button>
            <button
              type="button"
              onClick={() => setActiveForm('none')}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Add Stock Batch Form */}
      {activeForm === 'batch' && (
        <form
          onSubmit={handleCreateBatch}
          className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs"
        >
          <h3 className="text-base font-semibold text-slate-900">Log Incoming Stock Batch</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            A unique batch code (e.g., <code className="font-mono">B-20261203-001</code>) is
            generated automatically. Expiry date cannot be changed once saved.
          </p>

          {batchError && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {batchError}
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="batchProd" className="block text-xs font-medium text-slate-700">
                Product
              </label>
              <select
                id="batchProd"
                value={batchProductId}
                onChange={(e) => handleBatchProductSelect(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {products.map((prod) => (
                  <option key={prod.id} value={prod.id}>
                    {prod.name} ({formatProductSpec(prod)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="batchQty" className="block text-xs font-medium text-slate-700">
                How Many {selectedBatchUnit} Stored?
              </label>
              <div className="mt-1 flex overflow-hidden rounded-xl border border-slate-300 focus-within:border-emerald-600">
                <input
                  id="batchQty"
                  type="number"
                  required
                  min="0.001"
                  step="0.001"
                  value={batchQuantity}
                  onChange={(e) => setBatchQuantity(e.target.value)}
                  placeholder="e.g., 70"
                  className="w-full px-3 py-2 text-sm focus:outline-none"
                />
                <span className="flex items-center border-l border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
                  {selectedBatchUnit}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="batchCost" className="block text-xs font-medium text-slate-700">
                Cost Price (৳ per {selectedBatchUnit})
              </label>
              <input
                id="batchCost"
                type="number"
                required
                min="0"
                step="0.01"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="e.g., 12"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="batchSell" className="block text-xs font-medium text-slate-700">
                Selling Price (৳ per {selectedBatchUnit})
              </label>
              <input
                id="batchSell"
                type="number"
                required
                min="0"
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="e.g., 15"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="batchPurchase" className="block text-xs font-medium text-slate-700">
                Purchase Date
              </label>
              <input
                id="batchPurchase"
                type="date"
                required
                value={purchasedDate}
                onChange={(e) => setPurchasedDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="batchExpiry" className="block text-xs font-medium text-slate-700">
                Expiry Date (Locked after save)
              </label>
              <input
                id="batchExpiry"
                type="date"
                required
                min={purchasedDate}
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={savingBatch}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {savingBatch && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Stock Batch
            </button>
            <button
              type="button"
              onClick={() => setActiveForm('none')}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Search & Category Filter */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search products in Hal-Khata..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm"
          />
        </div>
        <select
          value={selectedCategoryFilter}
          onChange={(e) => setSelectedCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="all">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      {/* Products & Batches List */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="font-semibold text-slate-900">
            {products.length === 0 ? 'Your Digital Hal-Khata is empty' : 'No matching products'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {products.length === 0
              ? 'Click "Add Product & Stock" above to add an item (e.g., 70 packs of 50 ml milk) and its expiry date.'
              : 'Try clearing your search or switching category.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredProducts.map((product) => {
            const category = categoryMap.get(product.category_id)
            const productBatches = batches
              .filter((b) => b.product_id === product.id)
              .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))

            const totalAvailable = productBatches
              .filter((b) => b.status === 'active' && getDaysUntilExpiry(b.expiry_date) >= 0)
              .reduce((sum, b) => sum + Number(b.available_quantity), 0)

            const isLowStock = totalAvailable <= Number(product.low_stock_threshold)
            const specLabel = formatProductSpec(product)

            return (
              <div
                key={product.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{product.name}</h3>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        {specLabel}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                        {category?.name ?? 'Grocery'}
                      </span>
                      {isLowStock && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                          <AlertCircle className="h-3 w-3" />
                          Low Stock
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Default price: <strong>{formatBdt(Number(product.default_selling_price))}</strong> /{' '}
                      {product.unit} · Sellable stock:{' '}
                      <strong>
                        {totalAvailable} {product.unit}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 self-start">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingProductId((prev) => (prev === product.id ? null : product.id))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit Product
                    </button>
                    <button
                      type="button"
                      onClick={() => openBatchFormForProduct(product)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-600 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Batch
                    </button>
                  </div>
                </div>

                {editingProductId === product.id && (
                  <ProductEditInlineForm
                    product={product}
                    categories={categories}
                    onSaved={onDataChanged}
                    onCancel={() => setEditingProductId(null)}
                  />
                )}

                {productBatches.length === 0 ? (
                  <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
                    No batches logged yet for this item.
                  </p>
                ) : (
                  <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                    {productBatches.map((batch) => {
                      if (editingBatchId === batch.id) {
                        return (
                          <BatchEditInlineForm
                            key={batch.id}
                            batch={batch}
                            unit={product.unit}
                            onSaved={onDataChanged}
                            onCancel={() => setEditingBatchId(null)}
                          />
                        )
                      }

                      const daysLeft = getDaysUntilExpiry(batch.expiry_date)
                      const risk = getBatchRiskTier(
                        batch,
                        shop.critical_threshold_days,
                        shop.warning_threshold_days,
                      )
                      const isDepleted = batch.status === 'depleted' || batch.physical_quantity === 0

                      const badgeLabel = isDepleted
                        ? 'Depleted'
                        : risk === 'expired'
                          ? `Expired (${Math.abs(daysLeft)}d ago)`
                          : daysLeft === 0
                            ? 'Expires Today'
                            : risk === 'critical'
                              ? `Critical (${daysLeft}d left)`
                              : risk === 'warning'
                                ? `Warning (${daysLeft}d left)`
                                : `Fresh (${daysLeft}d left)`

                      return (
                        <div
                          key={batch.id}
                          className={`rounded-xl border p-3 text-xs ${
                            isDepleted
                              ? 'border-slate-200 bg-slate-50 text-slate-500'
                              : 'border-slate-200 bg-slate-50/70'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-slate-800">
                              {batch.batch_code}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                  isDepleted
                                    ? 'border-slate-200 bg-slate-100 text-slate-600'
                                    : RISK_STYLES[risk]
                                }`}
                              >
                                {badgeLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => setEditingBatchId(batch.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                            </div>
                          </div>

                          <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                            <div>
                              <span className="text-slate-500">Available</span>
                              <p className="font-semibold text-slate-900">
                                {Number(batch.available_quantity)} {product.unit}
                              </p>
                            </div>
                            <div>
                              <span className="text-slate-500">Reserved</span>
                              <p className="font-semibold text-slate-700">
                                {Number(batch.reserved_quantity)} {product.unit}
                              </p>
                            </div>
                            <div>
                              <span className="text-slate-500">Sell Price</span>
                              <p className="font-semibold text-slate-900">
                                {formatBdt(Number(batch.selling_price_per_unit))}
                              </p>
                            </div>
                          </div>

                          <p className="mt-2 text-[11px] text-slate-500">
                            Purchased: {batch.purchased_date} · Expiry:{' '}
                            <strong>{batch.expiry_date}</strong> (locked)
                            {risk === 'expired' && !isDepleted && (
                              <span className="ml-1 font-semibold text-rose-700">
                                · Blocked from sale/listing
                              </span>
                            )}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
