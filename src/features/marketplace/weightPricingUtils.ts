import type { Product } from '../../types/database'

export type PurchaseInputMode = 'weight' | 'amount'
export type MeasurementKind = 'weight' | 'volume' | 'count'
export type DisplayUnit = 'g' | 'kg' | 'ml' | 'L' | string

export interface MeasurementProfile {
  kind: MeasurementKind
  /** Grams (for weight) or milliliters (for volume) contained in 1 stored `product.unit`. Null for count items. */
  basePerUnit: number | null
  displayUnits: string[]
  defaultDisplayUnit: string
  pricingBasisLabel: string
}

export interface WeightCalculationResult {
  valid: boolean
  error: string | null
  quantityUnits: number
  grams: number | null
  measurementLabel: string
  totalPrice: number
  originalTotalPrice: number
  savingsAmount: number
}

export function roundTo3(value: number): number {
  return Math.round((value + 1e-9) * 1000) / 1000
}

export function floorTo3(value: number): number {
  return Math.floor((value + 1e-9) * 1000) / 1000
}

export function roundTo2(value: number): number {
  return Math.round((value + 1e-9) * 100) / 100
}

function unitToBaseGrams(unit: string, size = 1): number | null {
  const u = unit.trim().toLowerCase()
  if (u === 'kg' || u === 'kilogram' || u === 'kilograms') return size * 1000
  if (u === 'g' || u === 'gram' || u === 'grams') return size
  if (u === 'mg' || u === 'milligram' || u === 'milligrams') return size / 1000
  return null
}

function unitToBaseMl(unit: string, size = 1): number | null {
  const u = unit.trim().toLowerCase()
  if (u === 'liter' || u === 'liters' || u === 'litre' || u === 'litres' || u === 'l') {
    return size * 1000
  }
  if (u === 'ml' || u === 'milliliter' || u === 'milliliters' || u === 'millilitre') {
    return size
  }
  return null
}

/**
 * Classifies a product as weight-based, volume-based, or count-based across all supported units.
 */
export function classifyProductMeasurement(
  product: Pick<Product, 'unit' | 'package_size' | 'package_unit'>,
): MeasurementProfile {
  const pkgSize = Number(product.package_size ?? 1) || 1
  const unitG = unitToBaseGrams(product.unit, 1)
  if (unitG !== null) {
    return {
      kind: 'weight',
      basePerUnit: unitG,
      displayUnits: ['g', 'kg'],
      defaultDisplayUnit: unitG >= 1000 ? 'g' : 'g',
      pricingBasisLabel: 'per kg',
    }
  }

  const pkgG = unitToBaseGrams(product.package_unit || '', pkgSize)
  if (pkgG !== null) {
    return {
      kind: 'weight',
      basePerUnit: pkgG,
      displayUnits: ['g', 'kg'],
      defaultDisplayUnit: 'g',
      pricingBasisLabel: 'per kg',
    }
  }

  const unitMl = unitToBaseMl(product.unit, 1)
  if (unitMl !== null) {
    return {
      kind: 'volume',
      basePerUnit: unitMl,
      displayUnits: ['ml', 'L'],
      defaultDisplayUnit: 'ml',
      pricingBasisLabel: 'per L',
    }
  }

  const pkgMl = unitToBaseMl(product.package_unit || '', pkgSize)
  if (pkgMl !== null) {
    return {
      kind: 'volume',
      basePerUnit: pkgMl,
      displayUnits: ['ml', 'L'],
      defaultDisplayUnit: 'ml',
      pricingBasisLabel: 'per L',
    }
  }

  return {
    kind: 'count',
    basePerUnit: null,
    displayUnits: [product.unit],
    defaultDisplayUnit: product.unit,
    pricingBasisLabel: `per ${product.unit}`,
  }
}

/**
 * Computes comparable normalized price for filtering (BDT/kg for weight, BDT/L for volume, BDT/unit for count).
 */
export function getNormalizedComparablePrice(
  pricePerStoredUnit: number,
  product: Pick<Product, 'unit' | 'package_size' | 'package_unit'>,
): { normalizedPrice: number; basisLabel: string; kind: MeasurementKind } {
  const profile = classifyProductMeasurement(product)
  if (profile.kind === 'weight' && profile.basePerUnit && profile.basePerUnit > 0) {
    return {
      normalizedPrice: roundTo2((pricePerStoredUnit / profile.basePerUnit) * 1000),
      basisLabel: '৳/kg',
      kind: 'weight',
    }
  }
  if (profile.kind === 'volume' && profile.basePerUnit && profile.basePerUnit > 0) {
    return {
      normalizedPrice: roundTo2((pricePerStoredUnit / profile.basePerUnit) * 1000),
      basisLabel: '৳/L',
      kind: 'volume',
    }
  }
  return {
    normalizedPrice: roundTo2(pricePerStoredUnit),
    basisLabel: `৳/${product.unit}`,
    kind: 'count',
  }
}

/**
 * Legacy helper returning grams per stored unit for weight-based items (or null).
 */
export function getGramsPerUnit(
  product: Pick<Product, 'unit' | 'package_size' | 'package_unit'>,
): number | null {
  const profile = classifyProductMeasurement(product)
  return profile.kind === 'weight' ? profile.basePerUnit : null
}

export function formatGrams(grams: number): string {
  const rounded = Math.round(grams)
  if (rounded >= 1000) {
    const kg = roundTo3(rounded / 1000)
    return `${rounded.toLocaleString('en-BD')} g (${kg} kg)`
  }
  return `${rounded.toLocaleString('en-BD')} g`
}

export function formatVolumeMl(ml: number): string {
  const rounded = Math.round(ml)
  if (rounded >= 1000) {
    const liters = roundTo3(rounded / 1000)
    return `${rounded.toLocaleString('en-BD')} ml (${liters} L)`
  }
  return `${rounded.toLocaleString('en-BD')} ml`
}

export function formatMeasurementFromUnits(
  units: number,
  product: Pick<Product, 'unit' | 'package_size' | 'package_unit'>,
): string {
  const profile = classifyProductMeasurement(product)
  if (profile.kind === 'weight' && profile.basePerUnit) {
    return formatGrams(units * profile.basePerUnit)
  }
  if (profile.kind === 'volume' && profile.basePerUnit) {
    return formatVolumeMl(units * profile.basePerUnit)
  }
  return `${roundTo3(units)} ${product.unit}`
}

/**
 * Calculates validated stock units, measurement label, and BDT price from either:
 * - Weight / Volume / Quantity mode (with optional unit switcher like g vs kg, ml vs L)
 * - Monetary Amount mode (BDT ৳)
 */
export function calculatePurchaseFromInput(params: {
  mode: PurchaseInputMode
  rawValue: string
  selectedDisplayUnit?: string
  discountedUnitPrice: number
  originalUnitPrice: number
  maxAvailableUnits: number
  product: Pick<Product, 'unit' | 'package_size' | 'package_unit'>
}): WeightCalculationResult {
  const {
    mode,
    rawValue,
    selectedDisplayUnit,
    discountedUnitPrice,
    originalUnitPrice,
    maxAvailableUnits,
    product,
  } = params

  const profile = classifyProductMeasurement(product)
  const displayUnit = selectedDisplayUnit || profile.defaultDisplayUnit
  const trimmed = rawValue.trim()

  const emptyResult = (error: string | null): WeightCalculationResult => ({
    valid: false,
    error,
    quantityUnits: 0,
    grams: profile.kind === 'weight' ? 0 : null,
    measurementLabel: '',
    totalPrice: 0,
    originalTotalPrice: 0,
    savingsAmount: 0,
  })

  if (!trimmed) {
    return emptyResult(
      mode === 'weight'
        ? profile.kind === 'weight'
          ? `Enter weight in ${displayUnit}.`
          : profile.kind === 'volume'
            ? `Enter volume in ${displayUnit}.`
            : `Enter quantity in ${product.unit}.`
        : 'Enter the amount in BDT (৳) you want to spend.',
    )
  }

  const numeric = Number(trimmed)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return emptyResult(
      mode === 'weight'
        ? 'Please enter a value greater than 0.'
        : 'Amount must be greater than ৳0.',
    )
  }

  if (discountedUnitPrice <= 0) {
    return emptyResult('Listing price is invalid.')
  }

  if (maxAvailableUnits <= 0) {
    return emptyResult('No stock remains available for this item.')
  }

  let quantityUnits = 0

  if (mode === 'weight') {
    if (profile.kind === 'weight' && profile.basePerUnit) {
      const inputGrams = displayUnit === 'kg' ? numeric * 1000 : numeric
      quantityUnits = roundTo3(inputGrams / profile.basePerUnit)
    } else if (profile.kind === 'volume' && profile.basePerUnit) {
      const inputMl = displayUnit === 'L' ? numeric * 1000 : numeric
      quantityUnits = roundTo3(inputMl / profile.basePerUnit)
    } else {
      quantityUnits = roundTo3(numeric)
    }
  } else {
    quantityUnits = floorTo3(numeric / discountedUnitPrice)
  }

  if (quantityUnits < 0.001) {
    if (profile.kind === 'weight' && profile.basePerUnit) {
      const minGrams = Math.max(1, Math.ceil(profile.basePerUnit * 0.001))
      const minBdt = roundTo2(Math.max(0.01, discountedUnitPrice * 0.001))
      return emptyResult(
        mode === 'weight'
          ? `Minimum weight is ${minGrams} g.`
          : `Minimum spend is ৳${minBdt}.`,
      )
    }
    if (profile.kind === 'volume' && profile.basePerUnit) {
      const minMl = Math.max(1, Math.ceil(profile.basePerUnit * 0.001))
      const minBdt = roundTo2(Math.max(0.01, discountedUnitPrice * 0.001))
      return emptyResult(
        mode === 'weight'
          ? `Minimum volume is ${minMl} ml.`
          : `Minimum spend is ৳${minBdt}.`,
      )
    }
    return emptyResult(
      mode === 'weight'
        ? `Minimum quantity is 0.001 ${product.unit}.`
        : 'Amount is too small for minimum unit.',
    )
  }

  if (quantityUnits > maxAvailableUnits + 1e-6) {
    const maxSpend = roundTo2(maxAvailableUnits * discountedUnitPrice)
    const maxLabel = formatMeasurementFromUnits(maxAvailableUnits, product)
    return emptyResult(
      mode === 'weight'
        ? `Requested quantity exceeds available stock (${maxLabel} left).`
        : `Maximum spend for remaining stock is ৳${maxSpend.toLocaleString('en-BD')} (${maxLabel}).`,
    )
  }

  const safeUnits = Math.min(roundTo3(quantityUnits), maxAvailableUnits)
  const finalGrams =
    profile.kind === 'weight' && profile.basePerUnit
      ? Math.round(safeUnits * profile.basePerUnit)
      : null
  const totalPrice = roundTo2(safeUnits * discountedUnitPrice)
  const originalTotalPrice = roundTo2(safeUnits * originalUnitPrice)
  const savingsAmount = roundTo2(Math.max(0, originalTotalPrice - totalPrice))

  return {
    valid: true,
    error: null,
    quantityUnits: safeUnits,
    grams: finalGrams,
    measurementLabel: formatMeasurementFromUnits(safeUnits, product),
    totalPrice,
    originalTotalPrice,
    savingsAmount,
  }
}
