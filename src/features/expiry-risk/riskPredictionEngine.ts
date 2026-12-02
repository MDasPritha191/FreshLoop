import type { Category, InventoryBatch, Product, SalesTransaction } from '../../types/database'
import { getDaysUntilExpiry, getLocalTodayIso } from '../halkhata/halkhataUtils'

export type PredictedRiskLevel = 'Expired' | 'Critical Risk' | 'High Risk' | 'Watch' | 'Low Risk'

export interface BatchRiskAssessment {
  batch: InventoryBatch
  product: Product
  category: Category | null
  isExpired: boolean
  daysRemaining: number
  dailyVelocity: number
  isEstimatedVelocity: boolean
  unitsSoldLast14Days: number
  activeDaysWindow: number
  projectedUnitsSold: number
  projectedUnsoldSurplus: number
  valueAtRisk: number
  riskScore: number
  riskLevel: PredictedRiskLevel
  explanation: string
  recommendedDiscountPct: number | null
  suggestedPrice: number | null
}

function getLocalIsoFromTimestamp(isoTimestamp: string): string {
  const d = new Date(isoTimestamp)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`
}

function diffDaysBetweenIsos(earlierIso: string, laterIso: string): number {
  const [ey, em, ed] = earlierIso.split('-').map(Number)
  const [ly, lm, ld] = laterIso.split('-').map(Number)
  return Math.round((Date.UTC(ly, lm - 1, ld) - Date.UTC(ey, em - 1, ed)) / 86_400_000)
}

/**
 * Deterministic, transparent sell-through & expiry risk prediction engine.
 * Combines 14-day sales velocity with shop expiry reminder thresholds.
 */
export function assessBatchesRisk(params: {
  batches: InventoryBatch[]
  products: Product[]
  categories: Category[]
  sales: SalesTransaction[]
  criticalThresholdDays: number
  warningThresholdDays: number
}): BatchRiskAssessment[] {
  const {
    batches,
    products,
    categories,
    sales,
    criticalThresholdDays,
    warningThresholdDays,
  } = params

  const productMap = new Map(products.map((p) => [p.id, p]))
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const todayIso = getLocalTodayIso()
  const cutoffMs = Date.now() - 14 * 86_400_000

  // Group last-14-day sales by product
  const salesByProduct = new Map<string, { totalQty: number; earliestIso: string | null }>()
  for (const sale of sales) {
    const saleMs = new Date(sale.created_at).getTime()
    if (Number.isNaN(saleMs) || saleMs < cutoffMs) continue

    const saleIso = getLocalIsoFromTimestamp(sale.created_at)
    const current = salesByProduct.get(sale.product_id) ?? { totalQty: 0, earliestIso: null }
    current.totalQty += Number(sale.quantity_sold)
    if (!current.earliestIso || saleIso < current.earliestIso) {
      current.earliestIso = saleIso
    }
    salesByProduct.set(sale.product_id, current)
  }

  const assessments: BatchRiskAssessment[] = []

  for (const batch of batches) {
    if (Number(batch.physical_quantity) <= 0 || batch.status === 'depleted') {
      continue
    }

    const product = productMap.get(batch.product_id)
    if (!product) continue

    const category = categoryMap.get(product.category_id) ?? null
    const daysRemaining = getDaysUntilExpiry(batch.expiry_date)
    const isExpired = batch.status === 'expired' || daysRemaining < 0
    const availableQuantity = Number(batch.available_quantity)

    const salesStats = salesByProduct.get(product.id)
    const unitsSoldLast14Days = Number((salesStats?.totalQty ?? 0).toFixed(2))

    let activeDaysWindow = 1
    let dailyVelocity = 0
    let isEstimatedVelocity = false

    if (unitsSoldLast14Days > 0 && salesStats?.earliestIso) {
      const span = diffDaysBetweenIsos(salesStats.earliestIso, todayIso) + 1
      activeDaysWindow = Math.min(14, Math.max(1, span))
      dailyVelocity = Number((unitsSoldLast14Days / activeDaysWindow).toFixed(2))
    } else {
      isEstimatedVelocity = true
      const shelfLife = Math.max(category?.default_shelf_life_days ?? 7, 1)
      const baseline = (Number(batch.physical_quantity) / shelfLife) * 0.6
      dailyVelocity = Number(
        Math.max(0.25, Math.min(baseline, Number(batch.physical_quantity))).toFixed(2),
      )
    }

    const projectedUnitsSold = isExpired
      ? 0
      : Number((dailyVelocity * Math.max(daysRemaining, 0)).toFixed(2))

    const projectedUnsoldSurplus = isExpired
      ? availableQuantity
      : Number(Math.max(availableQuantity - projectedUnitsSold, 0).toFixed(2))

    const valueAtRisk = Number(
      (projectedUnsoldSurplus * Number(batch.cost_price_per_unit)).toFixed(2),
    )

    let riskScore = 0
    let riskLevel: PredictedRiskLevel = 'Low Risk'

    if (isExpired) {
      riskScore = 100
      riskLevel = 'Expired'
    } else {
      const surplusRatio = availableQuantity > 0 ? projectedUnsoldSurplus / availableQuantity : 0
      let timeScore = 5
      if (daysRemaining <= 0) {
        timeScore = 65
      } else if (daysRemaining <= criticalThresholdDays) {
        timeScore = 55
      } else if (daysRemaining <= warningThresholdDays) {
        timeScore = 35
      } else if (daysRemaining <= warningThresholdDays * 2) {
        timeScore = 15
      }

      const surplusScore = Math.round(surplusRatio * 35)
      riskScore = Math.min(99, timeScore + surplusScore)

      if (daysRemaining <= criticalThresholdDays || riskScore >= 80) {
        riskLevel = 'Critical Risk'
      } else if (
        (daysRemaining <= warningThresholdDays && surplusRatio >= 0.3) ||
        riskScore >= 55
      ) {
        riskLevel = 'High Risk'
      } else if (daysRemaining <= warningThresholdDays || riskScore >= 30) {
        riskLevel = 'Watch'
      } else {
        riskLevel = 'Low Risk'
      }
    }

    const velocityPhrase = isEstimatedVelocity
      ? `new item — estimated ~${dailyVelocity} ${product.unit}/day`
      : `selling ~${dailyVelocity} ${product.unit}/day (${activeDaysWindow}d avg)`

    let explanation = ''
    if (isExpired) {
      explanation = `Expired ${Math.abs(daysRemaining)} day(s) ago (${availableQuantity} ${
        product.unit
      } on shelf) — locked from discount or donation. Log write-off to clear.`
    } else if (daysRemaining === 0) {
      explanation = `Expires today! ${availableQuantity} ${product.unit} available, ${velocityPhrase} — ~${projectedUnsoldSurplus} ${product.unit} likely unsold unless marked down or donated today.`
    } else if (projectedUnsoldSurplus > 0) {
      explanation = `${availableQuantity} ${product.unit} available, ${velocityPhrase} — ~${projectedUnsoldSurplus} ${product.unit} likely unsold before expiry in ${daysRemaining} day(s).`
    } else {
      explanation = `${availableQuantity} ${product.unit} available, ${velocityPhrase} — projected to sell through before expiry in ${daysRemaining} day(s).`
    }

    let recommendedDiscountPct: number | null = null
    let suggestedPrice: number | null = null
    if (!isExpired) {
      const surplusRatio = availableQuantity > 0 ? projectedUnsoldSurplus / availableQuantity : 0
      if (daysRemaining <= 0) {
        recommendedDiscountPct = 50
      } else if (daysRemaining <= criticalThresholdDays) {
        recommendedDiscountPct = surplusRatio >= 0.5 ? 40 : 30
      } else if (daysRemaining <= warningThresholdDays) {
        recommendedDiscountPct = surplusRatio >= 0.5 ? 25 : 20
      } else {
        recommendedDiscountPct = 20
      }

      suggestedPrice = Number(
        (Number(batch.selling_price_per_unit) * (1 - recommendedDiscountPct / 100)).toFixed(2),
      )
    }

    assessments.push({
      batch,
      product,
      category,
      isExpired,
      daysRemaining,
      dailyVelocity,
      isEstimatedVelocity,
      unitsSoldLast14Days,
      activeDaysWindow,
      projectedUnitsSold,
      projectedUnsoldSurplus,
      valueAtRisk,
      riskScore,
      riskLevel,
      explanation,
      recommendedDiscountPct,
      suggestedPrice,
    })
  }

  return assessments.sort(
    (a, b) =>
      b.riskScore - a.riskScore ||
      a.daysRemaining - b.daysRemaining ||
      b.valueAtRisk - a.valueAtRisk,
  )
}
