import { Banknote, Loader2, Scale } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import type { Product } from '../../types/database'
import { formatBdt } from '../halkhata/halkhataUtils'
import {
  calculatePurchaseFromInput,
  formatGrams,
  getGramsPerUnit,
  type PurchaseInputMode,
  type WeightCalculationResult,
} from './weightPricingUtils'

interface WeightAmountSelectorProps {
  product: Pick<Product, 'name' | 'unit' | 'package_size' | 'package_unit'>
  discountedUnitPrice: number
  originalUnitPrice: number
  maxAvailableUnits: number
  initialMode?: PurchaseInputMode
  initialRawValue?: string
  compact?: boolean
  submitLabel: string
  submitting?: boolean
  secondarySubmitLabel?: string
  onSecondarySubmit?: (
    result: WeightCalculationResult,
    mode: PurchaseInputMode,
    rawInput: string,
  ) => void | Promise<void>
  disabled?: boolean
  secondaryAction?: ReactNode
  onSubmitSelection: (
    result: WeightCalculationResult,
    mode: PurchaseInputMode,
    rawInput: string,
  ) => void | Promise<void>
}

/**
 * Dual-mode purchase calculator supporting:
 * 1) Weight in grams (auto-calculates BDT price)
 * 2) Monetary amount in BDT ৳ (auto-calculates weight in grams)
 */
export function WeightAmountSelector({
  product,
  discountedUnitPrice,
  originalUnitPrice,
  maxAvailableUnits,
  initialMode = 'weight',
  initialRawValue,
  compact = false,
  submitLabel,
  submitting = false,
  secondarySubmitLabel,
  onSecondarySubmit,
  disabled = false,
  secondaryAction,
  onSubmitSelection,
}: WeightAmountSelectorProps) {
  const gramsPerUnit = getGramsPerUnit(product)
  const isWeightBased = gramsPerUnit !== null

  const defaultInitialValue =
    initialRawValue ??
    (initialMode === 'weight'
      ? isWeightBased
        ? String(Math.min(250, Math.max(1, Math.floor(maxAvailableUnits * gramsPerUnit))))
        : String(Math.min(1, maxAvailableUnits))
      : String(Math.min(50, Math.max(1, Math.floor(maxAvailableUnits * discountedUnitPrice)))))

  const [mode, setMode] = useState<PurchaseInputMode>(initialMode)
  const [rawValue, setRawValue] = useState<string>(defaultInitialValue)
  const [touched, setTouched] = useState(false)

  const calc = calculatePurchaseFromInput({
    mode,
    rawValue,
    discountedUnitPrice,
    originalUnitPrice,
    maxAvailableUnits,
    product,
  })

  const maxGrams = isWeightBased ? Math.floor(maxAvailableUnits * gramsPerUnit) : null
  const maxAmount = Math.floor(maxAvailableUnits * discountedUnitPrice * 100) / 100

  const handleModeSwitch = (nextMode: PurchaseInputMode) => {
    if (nextMode === mode) return
    setMode(nextMode)
    setTouched(false)

    // Convert current valid selection into the newly chosen mode cleanly
    if (calc.valid) {
      if (nextMode === 'amount') {
        setRawValue(String(calc.totalPrice))
      } else {
        setRawValue(
          isWeightBased && calc.grams !== null ? String(calc.grams) : String(calc.quantityUnits),
        )
      }
      return
    }

    if (nextMode === 'weight') {
      setRawValue(
        isWeightBased && maxGrams !== null
          ? String(Math.min(250, Math.max(1, maxGrams)))
          : String(Math.min(1, maxAvailableUnits)),
      )
    } else {
      setRawValue(String(Math.min(50, Math.max(1, Math.floor(maxAmount) || 1))))
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!calc.valid || disabled || submitting) return
    await onSubmitSelection(calc, mode, rawValue)
  }

  const weightPresets = isWeightBased
    ? [100, 250, 500, 1000].filter((g) => maxGrams === null || g <= maxGrams)
    : [1, 2, 5].filter((q) => q <= maxAvailableUnits)
  const amountPresets = [50, 100, 200].filter((a) => a <= maxAmount)

  const showError = Boolean(calc.error && (touched || rawValue.trim() !== ''))

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-2.5' : 'space-y-3.5'}>
      {/* Mode Toggle */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => handleModeSwitch('weight')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
            mode === 'weight'
              ? 'bg-white text-emerald-700 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Scale className="h-3.5 w-3.5 shrink-0" />
          <span>{isWeightBased ? 'By Weight (g)' : `By Qty (${product.unit})`}</span>
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch('amount')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
            mode === 'amount'
              ? 'bg-white text-emerald-700 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Banknote className="h-3.5 w-3.5 shrink-0" />
          <span>By Amount (৳)</span>
        </button>
      </div>

      {/* Input */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-slate-700">
            {mode === 'weight'
              ? isWeightBased
                ? 'Desired weight (grams)'
                : `Desired quantity (${product.unit})`
              : 'Amount to spend (BDT ৳)'}
          </label>
          <span className="text-[11px] text-slate-500">
            {mode === 'weight'
              ? isWeightBased && maxGrams !== null
                ? `Max ${maxGrams.toLocaleString('en-BD')} g`
                : `Max ${maxAvailableUnits} ${product.unit}`
              : `Max ${formatBdt(maxAmount)}`}
          </span>
        </div>

        <div
          className={`mt-1 flex overflow-hidden rounded-xl border bg-white focus-within:ring-2 ${
            showError
              ? 'border-rose-300 focus-within:border-rose-500 focus-within:ring-rose-100'
              : 'border-slate-300 focus-within:border-emerald-600 focus-within:ring-emerald-100'
          }`}
        >
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            value={rawValue}
            onChange={(e) => {
              setRawValue(e.target.value)
              setTouched(true)
            }}
            onBlur={() => setTouched(true)}
            placeholder={mode === 'weight' ? (isWeightBased ? 'e.g., 250' : 'e.g., 1') : 'e.g., 50'}
            aria-label={
              mode === 'weight'
                ? isWeightBased
                  ? `Weight in grams for ${product.name}`
                  : `Quantity in ${product.unit} for ${product.name}`
                : `Amount in BDT for ${product.name}`
            }
            className="w-full min-w-0 px-3 py-2 text-sm tabular-nums focus:outline-none"
          />
          <span className="flex shrink-0 items-center border-l border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">
            {mode === 'weight' ? (isWeightBased ? 'grams' : product.unit) : 'BDT ৳'}
          </span>
        </div>

        {/* Quick-Pick Chips */}
        {(mode === 'weight' ? weightPresets : amountPresets).length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {mode === 'weight'
              ? weightPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setRawValue(String(preset))
                      setTouched(true)
                    }}
                    className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      rawValue === String(preset)
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {isWeightBased
                      ? preset >= 1000
                        ? `${preset / 1000} kg`
                        : `${preset} g`
                      : `${preset} ${product.unit}`}
                  </button>
                ))
              : amountPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setRawValue(String(preset))
                      setTouched(true)
                    }}
                    className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      rawValue === String(preset)
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    ৳{preset}
                  </button>
                ))}
          </div>
        )}
      </div>

      {/* Validation Error OR Live Auto-Calculation */}
      {showError ? (
        <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700">
          {calc.error}
        </p>
      ) : (
        <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs">
          {mode === 'weight' ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Calculated Price</span>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatBdt(calc.totalPrice)}
                {calc.savingsAmount > 0 && (
                  <span className="ml-1.5 text-[11px] font-semibold text-emerald-700">
                    (Save {formatBdt(calc.savingsAmount)})
                  </span>
                )}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                {isWeightBased ? 'Calculated Weight' : 'Calculated Qty'}
              </span>
              <span className="font-bold text-slate-900 tabular-nums">
                {isWeightBased && calc.grams !== null
                  ? formatGrams(calc.grams)
                  : `${calc.quantityUnits} ${product.unit}`}
                <span className="ml-1.5 text-[11px] font-medium text-slate-500">
                  ({formatBdt(calc.totalPrice)})
                </span>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={disabled || submitting || !calc.valid}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
        >
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {submitLabel}
        </button>
        {secondarySubmitLabel && onSecondarySubmit && (
          <button
            type="button"
            disabled={disabled || submitting || !calc.valid}
            onClick={() => {
              setTouched(true)
              if (!calc.valid || disabled || submitting) return
              void onSecondarySubmit(calc, mode, rawValue)
            }}
            className="inline-flex items-center justify-center rounded-xl border border-emerald-600 bg-white px-3.5 py-2.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          >
            {secondarySubmitLabel}
          </button>
        )}
        {secondaryAction}
      </div>
    </form>
  )
}
