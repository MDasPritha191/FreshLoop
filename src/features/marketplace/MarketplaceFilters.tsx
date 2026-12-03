import { SlidersHorizontal, X } from 'lucide-react'
import { useState } from 'react'
import type { Category, Shop } from '../../types/database'
import type { ExpirationPreset, MarketplaceFilterState, SortKey } from './filterTypes'

const PRICE_PRESETS = [
  { label: 'Under ৳50', min: '', max: '50' },
  { label: '৳50–৳100', min: '50', max: '100' },
  { label: '৳100–৳250', min: '100', max: '250' },
  { label: '৳250–৳500', min: '250', max: '500' },
  { label: 'Above ৳500', min: '500', max: '' },
]

const EXPIRATION_OPTIONS: { value: ExpirationPreset; label: string }[] = [
  { value: 'any', label: 'Any expiration date' },
  { value: 'today', label: 'Expiring today' },
  { value: '3d', label: 'Within 3 days' },
  { value: '7d', label: 'Within 7 days' },
  { value: '15d', label: 'Within 15 days' },
  { value: '30d', label: 'Within 30 days' },
  { value: 'custom', label: 'Custom date range' },
]

interface MarketplaceFiltersProps {
  filters: MarketplaceFilterState
  categories: Category[]
  shops: Shop[]
  matchingCount: number
  hidePriceFilters?: boolean
  onChange: (next: MarketplaceFilterState) => void
  onReset: () => void
}

/**
 * Compact primary filter toolbar with desktop collapsible filter drawer and mobile bottom sheet.
 * Prevents filter bloat by hiding secondary options inside the drawer until opened.
 */
export function MarketplaceFilters({
  filters,
  categories,
  shops,
  matchingCount,
  hidePriceFilters = false,
  onChange,
  onReset,
}: MarketplaceFiltersProps) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [focusSection, setFocusSection] = useState<'all' | 'price' | 'expiration'>('all')

  const openPanel = (section: 'all' | 'price' | 'expiration') => {
    setFocusSection(section)
    setDrawerOpen(true)
  }

  const activeChips: { label: string; clear: () => void }[] = []

  if (filters.categoryId !== 'all') {
    const cat = categories.find((c) => c.id === filters.categoryId)
    activeChips.push({
      label: cat?.name ?? 'Category',
      clear: () => onChange({ ...filters, categoryId: 'all' }),
    })
  }
  if (filters.shopId !== 'all') {
    const shop = shops.find((s) => s.id === filters.shopId)
    activeChips.push({
      label: `Store: ${shop?.name ?? 'Selected'}`,
      clear: () => onChange({ ...filters, shopId: 'all' }),
    })
  }
  if (!hidePriceFilters && (filters.priceMin || filters.priceMax)) {
    const text =
      filters.priceMin && filters.priceMax
        ? `৳${filters.priceMin}–৳${filters.priceMax}`
        : filters.priceMax
          ? `Under ৳${filters.priceMax}`
          : `Above ৳${filters.priceMin}`
    activeChips.push({
      label: `Price: ${text}`,
      clear: () => onChange({ ...filters, priceMin: '', priceMax: '' }),
    })
  }
  if (filters.expirationPreset !== 'any') {
    const label =
      filters.expirationPreset === 'custom'
        ? `Expiry: ${filters.expiryFrom || '...'} → ${filters.expiryTo || '...'}`
        : (EXPIRATION_OPTIONS.find((o) => o.value === filters.expirationPreset)?.label ?? 'Expiry')
    activeChips.push({
      label,
      clear: () =>
        onChange({ ...filters, expirationPreset: 'any', expiryFrom: '', expiryTo: '' }),
    })
  }
  if (filters.minRating > 0) {
    activeChips.push({
      label: `${filters.minRating}+ ★ Store`,
      clear: () => onChange({ ...filters, minRating: 0 }),
    })
  }
  if (!hidePriceFilters && filters.minDiscount > 0) {
    activeChips.push({
      label: `${filters.minDiscount}%+ OFF`,
      clear: () => onChange({ ...filters, minDiscount: 0 }),
    })
  }
  if (filters.measurementKind !== 'all') {
    activeChips.push({
      label: `Unit: ${filters.measurementKind}`,
      clear: () => onChange({ ...filters, measurementKind: 'all' }),
    })
  }

  return (
    <div className="space-y-3">
      {/* Compact Primary Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openPanel('all')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C2434] hover:border-[#E85040]/50 sm:text-sm"
          >
            <SlidersHorizontal className="h-4 w-4 text-[#E85040]" />
            <span>Filters</span>
            {activeChips.length > 0 && (
              <span className="rounded-full bg-[#E85040] px-1.5 py-0.5 text-[10px] font-bold text-white">
                {activeChips.length}
              </span>
            )}
          </button>

          {!hidePriceFilters && (
            <button
              type="button"
              onClick={() => openPanel('price')}
              className={`inline-flex min-h-[40px] items-center rounded-[10px] border px-3.5 py-2 text-xs font-semibold sm:text-sm ${
                filters.priceMin || filters.priceMax
                  ? 'border-[#E85040] bg-[#FDECE7] text-[#C63D30]'
                  : 'border-[#E5E7EB] bg-white text-[#1C2434] hover:bg-[#F8F9FC]'
              }`}
            >
              Price
            </button>
          )}

          <button
            type="button"
            onClick={() => openPanel('expiration')}
            className={`inline-flex min-h-[40px] items-center rounded-[10px] border px-3.5 py-2 text-xs font-semibold sm:text-sm ${
              filters.expirationPreset !== 'any'
                ? 'border-[#E85040] bg-[#FDECE7] text-[#C63D30]'
                : 'border-[#E5E7EB] bg-white text-[#1C2434] hover:bg-[#F8F9FC]'
            }`}
          >
            Expiration
          </button>
        </div>

        {/* Sort Dropdown + Matching Count */}
        <div className="flex items-center gap-3">
          <span className="hidden text-xs font-medium text-[#687181] sm:inline">
            {matchingCount} product{matchingCount === 1 ? '' : 's'}
          </span>
          <select
            value={filters.sortBy}
            onChange={(e) => onChange({ ...filters, sortBy: e.target.value as SortKey })}
            aria-label="Sort products"
            className="min-h-[40px] rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#1C2434] focus:border-[#E85040] focus:outline-none sm:text-sm"
          >
            <option value="recommended">Sort: Recommended</option>
            {!hidePriceFilters && <option value="price_low">Price: Low to High</option>}
            {!hidePriceFilters && <option value="price_high">Price: High to Low</option>}
            <option value="expiring_soon">Expiring Soonest</option>
            {!hidePriceFilters && <option value="highest_discount">Highest Discount</option>}
            <option value="highest_rated">Highest Rated</option>
            <option value="newly_added">Newly Added</option>
          </select>
        </div>
      </div>

      {/* Removable Active Filter Chips */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={chip.clear}
              className="inline-flex items-center gap-1 rounded-full border border-[#E85040]/25 bg-[#FDECE7] px-3 py-1 text-xs font-semibold text-[#C63D30] hover:bg-[#E85040] hover:text-white"
            >
              <span>{chip.label}</span>
              <X className="h-3 w-3" />
            </button>
          ))}
          <button
            type="button"
            onClick={onReset}
            className="text-xs font-semibold text-[#687181] hover:text-[#1C2434] hover:underline"
          >
            Clear All
          </button>
        </div>
      )}

      {/* Filter Drawer (Desktop Side Drawer / Mobile Bottom Sheet) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-[#1C2434]/40 backdrop-blur-[1px] sm:items-stretch"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Product filters"
            className="flex max-h-[85vh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:h-full sm:max-h-full sm:max-w-md sm:rounded-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-[#1C2434]">Filters</h2>
                <p className="text-xs text-[#687181]">
                  {matchingCount} matching product{matchingCount === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close filters"
                className="rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
              {/* Price Section */}
              {!hidePriceFilters && (focusSection === 'all' || focusSection === 'price') && (
                <section className="space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#1C2434]">Price Range (BDT ৳)</h3>
                    <p className="text-xs text-[#687181]">
                      Uses discounted price (normalized to ৳/kg for weight, ৳/L for volume, or
                      ৳/unit for count).
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-medium text-[#687181]">Min (৳)</label>
                      <input
                        type="number"
                        min={0}
                        value={filters.priceMin}
                        onChange={(e) => onChange({ ...filters, priceMin: e.target.value })}
                        placeholder="0"
                        className="mt-1 min-h-[40px] w-full rounded-[10px] border border-[#E5E7EB] px-3 py-2 text-sm focus:border-[#E85040] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#687181]">Max (৳)</label>
                      <input
                        type="number"
                        min={0}
                        value={filters.priceMax}
                        onChange={(e) => onChange({ ...filters, priceMax: e.target.value })}
                        placeholder="1000"
                        className="mt-1 min-h-[40px] w-full rounded-[10px] border border-[#E5E7EB] px-3 py-2 text-sm focus:border-[#E85040] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <input
                      type="range"
                      min={20}
                      max={1000}
                      step={10}
                      value={Number(filters.priceMax) || 1000}
                      onChange={(e) => onChange({ ...filters, priceMax: e.target.value })}
                      aria-label="Maximum price slider"
                      className="w-full accent-[#E85040]"
                    />
                    <div className="flex justify-between text-[11px] text-[#687181]">
                      <span>৳20</span>
                      <span>Up to ৳{Number(filters.priceMax) || 1000}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {PRICE_PRESETS.map((preset) => {
                      const active =
                        filters.priceMin === preset.min && filters.priceMax === preset.max
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            onChange({
                              ...filters,
                              priceMin: preset.min,
                              priceMax: preset.max,
                            })
                          }
                          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                            active
                              ? 'border-[#E85040] bg-[#FDECE7] text-[#C63D30]'
                              : 'border-[#E5E7EB] bg-white text-[#687181] hover:bg-[#F8F9FC]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      )
                    })}
                  </div>
                </section>
              )}

              {/* Expiration Section */}
              {(focusSection === 'all' || focusSection === 'expiration') && (
                <section className="space-y-3">
                  <h3 className="text-sm font-bold text-[#1C2434]">Expiration</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {EXPIRATION_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          onChange({ ...filters, expirationPreset: opt.value })
                        }
                        className={`rounded-[10px] border px-3 py-2 text-left text-xs font-semibold ${
                          filters.expirationPreset === opt.value
                            ? 'border-[#E85040] bg-[#FDECE7] text-[#C63D30]'
                            : 'border-[#E5E7EB] bg-white text-[#687181] hover:bg-[#F8F9FC]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {filters.expirationPreset === 'custom' && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="block text-xs font-medium text-[#687181]">From</label>
                        <input
                          type="date"
                          value={filters.expiryFrom}
                          onChange={(e) =>
                            onChange({ ...filters, expiryFrom: e.target.value })
                          }
                          className="mt-1 min-h-[40px] w-full rounded-[10px] border border-[#E5E7EB] px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#687181]">To</label>
                        <input
                          type="date"
                          value={filters.expiryTo}
                          onChange={(e) => onChange({ ...filters, expiryTo: e.target.value })}
                          className="mt-1 min-h-[40px] w-full rounded-[10px] border border-[#E5E7EB] px-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Additional Filters */}
              {focusSection === 'all' && (
                <>
                  <section className="space-y-2">
                    <label className="block text-sm font-bold text-[#1C2434]">Store</label>
                    <select
                      value={filters.shopId}
                      onChange={(e) => onChange({ ...filters, shopId: e.target.value })}
                      className="min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm focus:border-[#E85040] focus:outline-none"
                    >
                      <option value="all">All Stores</option>
                      {shops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.area})
                        </option>
                      ))}
                    </select>
                  </section>

                  <section className="space-y-2">
                    <label className="block text-sm font-bold text-[#1C2434]">
                      Measurement Basis
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'weight', label: 'Weight' },
                          { id: 'volume', label: 'Volume' },
                          { id: 'count', label: 'Count' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onChange({ ...filters, measurementKind: m.id })}
                          className={`rounded-[10px] border py-2 text-xs font-semibold ${
                            filters.measurementKind === m.id
                              ? 'border-[#E85040] bg-[#FDECE7] text-[#C63D30]'
                              : 'border-[#E5E7EB] bg-white text-[#687181]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2">
                    <label className="block text-sm font-bold text-[#1C2434]">Store Rating</label>
                    <div className="grid grid-cols-3 gap-2">
                      {[0, 3, 4].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => onChange({ ...filters, minRating: r })}
                          className={`rounded-[10px] border py-2 text-xs font-semibold ${
                            filters.minRating === r
                              ? 'border-[#E85040] bg-[#FDECE7] text-[#C63D30]'
                              : 'border-[#E5E7EB] bg-white text-[#687181]'
                          }`}
                        >
                          {r === 0 ? 'Any' : `${r}.0+ ★`}
                        </button>
                      ))}
                    </div>
                  </section>

                  {!hidePriceFilters && (
                    <section className="space-y-2">
                      <label className="block text-sm font-bold text-[#1C2434]">
                        Minimum Discount
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[0, 20, 30, 50].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => onChange({ ...filters, minDiscount: pct })}
                            className={`rounded-[10px] border py-2 text-xs font-semibold ${
                              filters.minDiscount === pct
                                ? 'border-[#E85040] bg-[#FDECE7] text-[#C63D30]'
                                : 'border-[#E5E7EB] bg-white text-[#687181]'
                            }`}
                          >
                            {pct === 0 ? 'Any' : `${pct}%+`}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-3 border-t border-[#E5E7EB] p-4">
              <button
                type="button"
                onClick={onReset}
                className="min-h-[44px] rounded-[10px] border border-[#E5E7EB] px-4 text-sm font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[44px] flex-1 rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30]"
              >
                Show Results ({matchingCount})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
