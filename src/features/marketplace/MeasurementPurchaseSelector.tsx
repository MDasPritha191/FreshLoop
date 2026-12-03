import { Banknote, Loader2, Minus, Package, Plus, Scale } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import type { Product } from '../../types/database'
import { formatBdt } from '../halkhata/halkhataUtils'
import {
  calculatePurchaseFromInput,
  classifyProductMeasurement,
  formatMeasurementFromUnits,
  roundTo3,
  type PurchaseInputMode,
  type WeightCalculationResult,
} from './weightPricingUtils'

interface MeasurementPurchaseSelectorProps {
  product: Pick<Product, 'name' | 'unit' | 'package_size' | 'package_unit'>
  discountedUnitPrice: number
  originalUnitPrice: number
  maxAvailableUnits: number
  initialMode?: PurchaseInputMode
  initialRawValue?: string
  initialDisplayUnit?: string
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
  onSelectionChange?: (result: WeightCalculationResult) => void
  onSubmitSelection: (
    result: WeightCalculationResult,
    mode: PurchaseInputMode,
    rawInput: string,
  ) => void | Promise<void>
}

/**
 * Unified, simplified purchasing control supporting:
 * - Weight-based items: By Weight (g / kg dropdown + quick chips) | By Amount (৳)
 * - Volume-based items: By Volume (ml / L dropdown + quick chips) | By Amount (৳)
 * - Count-based items: By Quantity ([-] 1 [+] stepper) | By Amount (৳)
 */
export function MeasurementPurchaseSelector({
  product,
  discountedUnitPrice,
  originalUnitPrice,
  maxAvailableUnits,
  initialMode = 'weight',
  initialRawValue,
  initialDisplayUnit,
  submitLabel,
  submitting = false,
  secondarySubmitLabel,
  onSecondarySubmit,
  disabled = false,
  secondaryAction,
  onSubmitSelection,
}: MeasurementPurchaseSelectorProps) {
  const profile = classifyProductMeasurement(product)
  const [mode, setMode] = useState<PurchaseInputMode>(initialMode)
  const [displayUnit, setDisplayUnit] = useState<string>(
    initialDisplayUnit && profile.displayUnits.includes(initialDisplayUnit)
      ? initialDisplayUnit
      : profile.defaultDisplayUnit,
  )

  const getDefaultInput = (targetMode: PurchaseInputMode, targetUnit: string): string => {
    if (targetMode === 'amount') {
      const maxAmt = Math.floor(maxAvailableUnits * discountedUnitPrice)
      return String(Math.min(100, Math.max(1, maxAmt)))
    }
    if (profile.kind === 'weight' && profile.basePerUnit) {
      const maxG = Math.floor(maxAvailableUnits * profile.basePerUnit)
      return targetUnit === 'kg'
        ? String(roundTo3(Math.min(1, maxAvailableUnits)))
        : String(Math.min(250, Math.max(1, maxG)))
    }
    if (profile.kind === 'volume' && profile.basePerUnit) {
      const maxMl = Math.floor(maxAvailableUnits * profile.basePerUnit)
      return targetUnit === 'L'
        ? String(roundTo3(Math.min(1, maxAvailableUnits)))
        : String(Math.min(250, Math.max(1, maxMl)))
    }
    return String(Math.min(1, Math.max(1, Math.floor(maxAvailableUnits) || maxAvailableUnits)))
  }

  const [rawValue, setRawValue] = useState<string>(
    () => initialRawValue ?? getDefaultInput(initialMode, displayUnit),
  )
  const [touched, setTouched] = useState(false)

  const calc = calculatePurchaseFromInput({
    mode,
    rawValue,
    selectedDisplayUnit: displayUnit,
    discountedUnitPrice,
    originalUnitPrice,
    maxAvailableUnits,
    product,
  })

  const maxAmount = Math.floor(maxAvailableUnits * discountedUnitPrice * 100) / 100

  const handleModeSwitch = (nextMode: PurchaseInputMode) => {
    if (nextMode === mode) return
    setMode(nextMode)
    setTouched(false)

    if (calc.valid) {
      if (nextMode === 'amount') {
        setRawValue(String(calc.totalPrice))
      } else if (profile.kind === 'weight' && profile.basePerUnit) {
        const g = Math.round(calc.quantityUnits * profile.basePerUnit)
        setRawValue(displayUnit === 'kg' ? String(roundTo3(g / 1000)) : String(g))
      } else if (profile.kind === 'volume' && profile.basePerUnit) {
        const ml = Math.round(calc.quantityUnits * profile.basePerUnit)
        setRawValue(displayUnit === 'L' ? String(roundTo3(ml / 1000)) : String(ml))
      } else {
        setRawValue(String(calc.quantityUnits))
      }
      return
    }

    setRawValue(getDefaultInput(nextMode, displayUnit))
  }

  const handleDisplayUnitChange = (nextUnit: string) => {
    if (nextUnit === displayUnit) return
    const num = Number(rawValue)
    if (Number.isFinite(num) && num > 0) {
      if ((displayUnit === 'g' && nextUnit === 'kg') || (displayUnit === 'ml' && nextUnit === 'L')) {
        setRawValue(String(roundTo3(num / 1000)))
      } else if (
        (displayUnit === 'kg' && nextUnit === 'g') ||
        (displayUnit === 'L' && nextUnit === 'ml')
      ) {
        setRawValue(String(Math.round(num * 1000)))
      }
    }
    setDisplayUnit(nextUnit)
  }

  const handleStepCount = (delta: number) => {
    const current = Number(rawValue) || 0
    const next = Math.max(1, Math.min(maxAvailableUnits, Math.round(current + delta)))
    setRawValue(String(next))
    setTouched(true)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!calc.valid || disabled || submitting) return
    await onSubmitSelection(calc, mode, rawValue)
  }

  const presets: { label: string; value: string; unit?: string }[] = (() => {
    if (mode === 'amount') {
      return [50, 100, 200, 500]
        .filter((amt) => amt <= maxAmount)
        .map((amt) => ({ label: `৳${amt}`, value: String(amt) }))
    }
    if (profile.kind === 'weight' && profile.basePerUnit) {
      const maxG = Math.floor(maxAvailableUnits * profile.basePerUnit)
      return [
        { g: 100, label: '100 g', unit: 'g', val: '100' },
        { g: 250, label: '250 g', unit: 'g', val: '250' },
        { g: 500, label: '500 g', unit: 'g', val: '500' },
        { g: 1000, label: '1 kg', unit: 'kg', val: '1' },
      ]
        .filter((p) => p.g <= maxG)
        .map((p) => ({ label: p.label, value: p.val, unit: p.unit }))
    }
    if (profile.kind === 'volume' && profile.basePerUnit) {
      const maxMl = Math.floor(maxAvailableUnits * profile.basePerUnit)
      return [
        { ml: 100, label: '100 ml', unit: 'ml', val: '100' },
        { ml: 250, label: '250 ml', unit: 'ml', val: '250' },
        { ml: 500, label: '500 ml', unit: 'ml', val: '500' },
        { ml: 1000, label: '1 L', unit: 'L', val: '1' },
      ]
        .filter((p) => p.ml <= maxMl)
        .map((p) => ({ label: p.label, value: p.val, unit: p.unit }))
    }
    return []
  })()

  const firstModeLabel =
    profile.kind === 'weight'
      ? 'By Weight'
      : profile.kind === 'volume'
        ? 'By Volume'
        : 'By Quantity'

  const showError = Boolean(calc.error && (touched || rawValue.trim() !== ''))

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Relevant 2-option Segmented Selector */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F8F9FC] p-1 border border-[#E5E7EB]">
        <button
          type="button"
          onClick={() => handleModeSwitch('weight')}
          className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
            mode === 'weight'
              ? 'bg-[#E85040] text-white shadow-xs'
              : 'text-[#687181] hover:text-[#1C2434]'
          }`}
        >
          {profile.kind === 'count' ? (
            <Package className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Scale className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{firstModeLabel}</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeSwitch('amount')}
          className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
            mode === 'amount'
              ? 'bg-[#E85040] text-white shadow-xs'
              : 'text-[#687181] hover:text-[#1C2434]'
          }`}
        >
          <Banknote className="h-3.5 w-3.5 shrink-0" />
          <span>By Amount</span>
        </button>
      </div>

      {/* Single Clean Input Row */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-[#1C2434]">
            {mode === 'amount'
              ? 'Amount to spend (BDT ৳)'
              : profile.kind === 'weight'
                ? 'Desired weight'
                : profile.kind === 'volume'
                  ? 'Desired volume'
                  : `Desired quantity (${product.unit})`}
          </label>
          <span className="text-[11px] text-[#687181]">
            Max: {mode === 'amount' ? formatBdt(maxAmount) : formatMeasurementFromUnits(maxAvailableUnits, product)}
          </span>
        </div>

        {mode === 'weight' && profile.kind === 'count' ? (
          /* Familiar [-] N [+] Stepper for Count-Based Items */
          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleStepCount(-1)}
              aria-label="Decrease quantity"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white text-[#1C2434] hover:bg-[#F8F9FC]"
            >
              <Minus className="h-4 w-4" />
            </button>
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
              aria-label={`Quantity in ${product.unit}`}
              className="h-11 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-center text-sm font-bold text-[#1C2434] tabular-nums focus:border-[#E85040] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleStepCount(1)}
              aria-label="Increase quantity"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white text-[#1C2434] hover:bg-[#F8F9FC]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        ) : (
          /* Single Input + Unit Selector (or ৳ badge) */
          <div
            className={`mt-1.5 flex min-h-[44px] overflow-hidden rounded-[10px] border bg-white focus-within:ring-2 ${
              showError
                ? 'border-[#B91C1C] focus-within:border-[#B91C1C] focus-within:ring-red-100'
                : 'border-[#E5E7EB] focus-within:border-[#E85040] focus-within:ring-[#FDECE7]'
            }`}
          >
            {mode === 'amount' && (
              <span className="flex items-center border-r border-[#E5E7EB] bg-[#F8F9FC] px-3 text-sm font-semibold text-[#1C2434]">
                ৳
              </span>
            )}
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
              placeholder={mode === 'amount' ? 'e.g., 100' : 'e.g., 500'}
              className="w-full min-w-0 px-3.5 py-2.5 text-sm font-medium text-[#1C2434] tabular-nums focus:outline-none"
            />
            {mode === 'weight' && profile.displayUnits.length > 1 ? (
              <select
                value={displayUnit}
                onChange={(e) => handleDisplayUnitChange(e.target.value)}
                aria-label="Select measurement unit"
                className="border-l border-[#E5E7EB] bg-[#F8F9FC] px-3 text-xs font-semibold text-[#1C2434] focus:outline-none"
              >
                {profile.displayUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            ) : (
              <span className="flex shrink-0 items-center border-l border-[#E5E7EB] bg-[#F8F9FC] px-3 text-xs font-semibold text-[#687181]">
                {mode === 'amount' ? 'BDT' : displayUnit}
              </span>
            )}
          </div>
        )}

        {/* Quick-Select Chips */}
        {presets.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {presets.map((preset) => {
              const isSelected =
                rawValue === preset.value && (!preset.unit || preset.unit === displayUnit)
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    if (preset.unit) setDisplayUnit(preset.unit)
                    setRawValue(preset.value)
                    setTouched(true)
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    isSelected
                      ? 'border-[#E85040] bg-[#FDECE7] font-semibold text-[#C63D30]'
                      : 'border-[#E5E7EB] bg-white text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]'
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Inline Validation OR Immediate Calculated Output */}
      {showError ? (
        <p className="rounded-[10px] bg-red-50 px-3 py-2 text-xs font-medium text-[#B91C1C]">
          {calc.error}
        </p>
      ) : (
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] px-3.5 py-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#687181]">
              {mode === 'amount' ? 'Calculated Quantity' : 'Selected'}
            </span>
            <span className="font-semibold text-[#1C2434] tabular-nums">
              {calc.measurementLabel}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[#687181]">Total Price</span>
            <span className="text-sm font-bold text-[#1C2434] tabular-nums">
              {formatBdt(calc.totalPrice)}
              {calc.savingsAmount > 0 && (
                <span className="ml-1.5 text-xs font-semibold text-[#E85040]">
                  (Save {formatBdt(calc.savingsAmount)})
                </span>
              )}
            </span>
          </div>
        </div>
      )}

      {/* Primary Action(s) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={disabled || submitting || !calc.valid}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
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
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-[#E85040] bg-white px-4 py-2.5 text-sm font-semibold text-[#C63D30] hover:bg-[#FDECE7] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {secondarySubmitLabel}
          </button>
        )}
        {secondaryAction}
      </div>
    </form>
  )
}
