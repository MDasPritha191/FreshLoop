import type { Product } from '../../types/database'

export type PurchaseInputMode = 'weight' | 'amount'

export interface WeightCalculationResult {
  valid: boolean
  error: string | null
  quantityUnits: number
  grams: number | null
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

/**
 * Returns how many grams correspond to 1 counting unit of the product,
 * or null when the product is sold by count/volume without a gram weight.
 */
export function getGramsPerUnit(
  product: Pick<Product, 'unit' | 'package_size' | 'package_unit'>,
): number | null {
  const unit = product.unit.toLowerCase()
  const pkgUnit = (product.package_unit || '').toLowerCase()
  const pkgSize = Number(product.package_size ?? 1)

  if (unit === 'kg') return 1000
  if (unit === 'g') return 1
  if (pkgUnit === 'kg' && pkgSize > 0) return pkgSize * 1000
  if (pkgUnit === 'g' && pkgSize > 0) return pkgSize
  return null
}

/**
 * Formats a gram value in a human-friendly way (e.g., "250 g" or "1,500 g (1.5 kg)").
 */
export function formatGrams(grams: number): string {
  const rounded = Math.round(grams)
  if (rounded >= 1000) {
    const kg = roundTo3(rounded / 1000)
    return `${rounded.toLocaleString('en-BD')} g (${kg} kg)`
  }
  return `${rounded.toLocaleString('en-BD')} g`
}

/**
 * Computes validated reservation units, weight in grams (when weight-based), and BDT price
 * from either a desired weight/quantity input or a target monetary amount.
 */
export function calculatePurchaseFromInput(params: {
  mode: PurchaseInputMode
  rawValue: string
  discountedUnitPrice: number
  originalUnitPrice: number
  maxAvailableUnits: number
  product: Pick<Product, 'unit' | 'package_size' | 'package_unit'>
}): WeightCalculationResult {
  const { mode, rawValue, discountedUnitPrice, originalUnitPrice, maxAvailableUnits, product } =
    params
  const gramsPerUnit = getGramsPerUnit(product)
  const trimmed = rawValue.trim()

  const emptyResult = (error: string | null): WeightCalculationResult => ({
    valid: false,
    error,
    quantityUnits: 0,
    grams: gramsPerUnit !== null ? 0 : null,
    totalPrice: 0,
    originalTotalPrice: 0,
    savingsAmount: 0,
  })

  if (!trimmed) {
    return emptyResult(
      mode === 'weight'
        ? gramsPerUnit !== null
          ? 'Enter a desired weight in grams.'
          : `Enter a quantity in ${product.unit}.`
        : 'Enter the amount in BDT (৳) you want to spend.',
    )
  }

  const numeric = Number(trimmed)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return emptyResult(
      mode === 'weight'
        ? gramsPerUnit !== null
          ? 'Weight must be greater than 0 grams.'
          : `Quantity must be greater than 0 ${product.unit}.`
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
  let grams: number | null = null

  if (mode === 'weight') {
    if (gramsPerUnit !== null) {
      grams = numeric
      quantityUnits = roundTo3(numeric / gramsPerUnit)
    } else {
      quantityUnits = roundTo3(numeric)
      grams = null
    }
  } else {
    quantityUnits = floorTo3(numeric / discountedUnitPrice)
    grams = gramsPerUnit !== null ? Math.round(quantityUnits * gramsPerUnit) : null
  }

  if (quantityUnits < 0.001) {
    if (gramsPerUnit !== null) {
      const minGrams = Math.max(1, Math.ceil(gramsPerUnit * 0.001))
      const minBdt = roundTo2(Math.max(0.01, discountedUnitPrice * 0.001))
      return emptyResult(
        mode === 'weight'
          ? `Minimum weight is ${minGrams} g.`
          : `Amount is too small — minimum spend is ৳${minBdt}.`,
      )
    }
    return emptyResult(
      mode === 'weight'
        ? `Minimum quantity is 0.001 ${product.unit}.`
        : `Amount is too small for minimum order unit.`,
    )
  }

  if (quantityUnits > maxAvailableUnits + 1e-6) {
    if (gramsPerUnit !== null) {
      const maxGrams = Math.floor(maxAvailableUnits * gramsPerUnit)
      const maxSpend = roundTo2(maxAvailableUnits * discountedUnitPrice)
      return emptyResult(
        mode === 'weight'
          ? `Only ${maxGrams.toLocaleString('en-BD')} g (${roundTo3(maxAvailableUnits)} ${product.unit}) left in stock.`
          : `Maximum spend for remaining stock is ৳${maxSpend.toLocaleString('en-BD')} (${maxGrams.toLocaleString('en-BD')} g).`,
      )
    }
    const maxSpend = roundTo2(maxAvailableUnits * discountedUnitPrice)
    return emptyResult(
      mode === 'weight'
        ? `Only ${roundTo3(maxAvailableUnits)} ${product.unit} left in stock.`
        : `Maximum spend for remaining stock is ৳${maxSpend.toLocaleString('en-BD')}.`,
    )
  }

  const safeUnits = Math.min(roundTo3(quantityUnits), maxAvailableUnits)
  const finalGrams = gramsPerUnit !== null ? Math.round(safeUnits * gramsPerUnit) : grams
  const totalPrice = roundTo2(safeUnits * discountedUnitPrice)
  const originalTotalPrice = roundTo2(safeUnits * originalUnitPrice)
  const savingsAmount = roundTo2(Math.max(0, originalTotalPrice - totalPrice))

  return {
    valid: true,
    error: null,
    quantityUnits: safeUnits,
    grams: finalGrams,
    totalPrice,
    originalTotalPrice,
    savingsAmount,
  }
}
