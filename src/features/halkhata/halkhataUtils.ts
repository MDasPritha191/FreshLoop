import type { InventoryBatch, Product } from '../../types/database'

export type RiskTier = 'expired' | 'critical' | 'warning' | 'fresh'

/**
 * Formats a product's pack/item measurement alongside its counting unit (e.g. "50 ml / pack").
 */
export function formatProductSpec(
  product: Pick<Product, 'package_size' | 'package_unit' | 'unit'>,
): string {
  const size = Number(product.package_size ?? 1)
  const pkgUnit = product.package_unit || product.unit
  if (size === 1 && pkgUnit === product.unit) {
    return product.unit
  }
  return `${size} ${pkgUnit} / ${product.unit}`
}

/**
 * Returns today's local calendar date in YYYY-MM-DD format (important for Asia/Dhaka UTC+6).
 */
export function getLocalTodayIso(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Adds a number of days to a YYYY-MM-DD date string and returns YYYY-MM-DD.
 */
export function addDaysToIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number)
  const date = new Date(y, (m || 1) - 1, d || 1)
  date.setDate(date.getDate() + days)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Computes calendar days remaining until expiry relative to local today.
 * Negative values mean already expired.
 */
export function getDaysUntilExpiry(expiryDateIso: string): number {
  const todayIso = getLocalTodayIso()
  const [ty, tm, td] = todayIso.split('-').map(Number)
  const [ey, em, ed] = expiryDateIso.split('-').map(Number)
  const todayMs = Date.UTC(ty, tm - 1, td)
  const expiryMs = Date.UTC(ey, em - 1, ed)
  return Math.round((expiryMs - todayMs) / 86_400_000)
}

/**
 * Determines visual expiry risk tier using the shop's configurable thresholds.
 */
export function getBatchRiskTier(
  batch: Pick<InventoryBatch, 'expiry_date' | 'status'>,
  criticalDays: number,
  warningDays: number,
): RiskTier {
  const daysLeft = getDaysUntilExpiry(batch.expiry_date)
  if (batch.status === 'expired' || daysLeft < 0) {
    return 'expired'
  }
  if (daysLeft <= criticalDays) {
    return 'critical'
  }
  if (daysLeft <= warningDays) {
    return 'warning'
  }
  return 'fresh'
}

/**
 * Formats an amount in Bangladesh Taka (BDT).
 */
export function formatBdt(amount: number): string {
  return `৳${Number(amount).toLocaleString('en-BD', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

/**
 * Returns non-expired active batches with available stock for a product, sorted FEFO (earliest expiry first).
 */
export function getSellableBatchesFEFO(
  batches: InventoryBatch[],
  productId: string,
): InventoryBatch[] {
  return batches
    .filter(
      (b) =>
        b.product_id === productId &&
        b.status === 'active' &&
        getDaysUntilExpiry(b.expiry_date) >= 0 &&
        b.available_quantity > 0,
    )
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date) || a.created_at.localeCompare(b.created_at))
}
