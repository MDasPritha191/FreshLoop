import type {
  BatchRiskAction,
  DiscountListing,
  DiscountOrder,
  DonationClaim,
  DonationOffer,
  InventoryBatch,
  Product,
  SalesTransaction,
} from '../../types/database'

export interface ImpactAnalyticsInput {
  products: Product[]
  batches: InventoryBatch[]
  sales: SalesTransaction[]
  discountListings: DiscountListing[]
  discountOrders: DiscountOrder[]
  donationOffers: DonationOffer[]
  donationClaims: DonationClaim[]
  riskActions: BatchRiskAction[]
}

export interface ChannelBreakdownItem {
  key: 'regular_sales' | 'discount_rescues' | 'food_donations' | 'expired_writeoffs'
  label: string
  units: number
  amountBdt: number
  amountLabel: string
  sharePct: number
  barColorClass: string
}

export interface ImpactMetrics {
  // Section A — Verified Actuals (100% Confirmed Database Records)
  discountedUnitsRescued: number
  discountedOrdersCompletedCount: number
  customerMoneySavedBdt: number
  shopRecoveryRevenueBdt: number

  donatedUnitsCollected: number
  donationCollectionsCount: number
  donatedRetailValueBdt: number

  regularUnitsSold: number
  regularSalesCount: number
  regularRevenueBdt: number

  expiredWriteOffUnits: number
  expiredWriteOffCount: number
  expiredWriteOffCostBdt: number

  // Section B — Estimated Waste Prevented (Clearly Labeled Estimate)
  estimatedDiscountKg: number
  estimatedDonatedKg: number
  estimatedWastePreventedKg: number

  // Channel comparison breakdown
  totalTrackedUnits: number
  channelBreakdown: ChannelBreakdownItem[]
}

/**
 * Estimates single-unit food weight in kilograms using exact stored units or pack size when known,
 * falling back to a conservative 0.35 kg average for unmeasured packs/pieces.
 */
export function estimateUnitWeightKg(
  product: Pick<Product, 'unit' | 'package_size' | 'package_unit'> | undefined,
): number {
  if (!product) return 0.35

  const unit = product.unit.toLowerCase()
  const pkgUnit = (product.package_unit || '').toLowerCase()
  const pkgSize = Number(product.package_size ?? 1)

  if (unit === 'kg' || unit === 'liter') return 1.0
  if (unit === 'g' || unit === 'ml') return 0.001

  if (pkgSize > 0) {
    if (pkgUnit === 'kg' || pkgUnit === 'liter') return pkgSize
    if (pkgUnit === 'g' || pkgUnit === 'ml') return pkgSize / 1000
  }

  return 0.35
}

/**
 * Computes strictly honest platform or shop-level impact analytics from confirmed database records.
 * Never fabricates numbers; returns 0 cleanly when no confirmed records exist.
 */
export function computeImpactMetrics(input: ImpactAnalyticsInput): ImpactMetrics {
  const productMap = new Map(input.products.map((p) => [p.id, p]))
  const batchMap = new Map(input.batches.map((b) => [b.id, b]))
  const listingMap = new Map(input.discountListings.map((l) => [l.id, l]))
  const offerMap = new Map(input.donationOffers.map((o) => [o.id, o]))

  // 1. Discounted Deals Rescued (picked_up orders ONLY)
  const pickedUpOrders = input.discountOrders.filter((o) => o.status === 'picked_up')
  let discountedUnitsRescued = 0
  let customerMoneySavedBdt = 0
  let shopRecoveryRevenueBdt = 0
  let estimatedDiscountKg = 0

  for (const order of pickedUpOrders) {
    const qty = Number(order.quantity)
    const listing = listingMap.get(order.listing_id)
    const batch = batchMap.get(order.batch_id)
    const product =
      (listing ? productMap.get(listing.product_id) : undefined) ??
      (batch ? productMap.get(batch.product_id) : undefined)

    const originalPrice = Number(
      listing?.original_unit_price ?? batch?.selling_price_per_unit ?? order.unit_price,
    )
    const savedPerUnit = Math.max(originalPrice - Number(order.unit_price), 0)

    discountedUnitsRescued += qty
    customerMoneySavedBdt += savedPerUnit * qty
    shopRecoveryRevenueBdt += Number(order.total_amount)
    estimatedDiscountKg += qty * estimateUnitWeightKg(product)
  }

  // 2. Surplus Food Donated (collected claims ONLY)
  const collectedClaims = input.donationClaims.filter((c) => c.status === 'collected')
  let donatedUnitsCollected = 0
  let donatedRetailValueBdt = 0
  let estimatedDonatedKg = 0

  for (const claim of collectedClaims) {
    const qty = Number(claim.quantity)
    const offer = offerMap.get(claim.offer_id)
    const batch = batchMap.get(claim.batch_id)
    const product =
      (offer ? productMap.get(offer.product_id) : undefined) ??
      (batch ? productMap.get(batch.product_id) : undefined)

    const unitRetailValue = batch
      ? Number(batch.selling_price_per_unit)
      : offer && Number(offer.offered_quantity) > 0
        ? Number(offer.estimated_retail_value) / Number(offer.offered_quantity)
        : 0

    donatedUnitsCollected += qty
    donatedRetailValueBdt += qty * unitRetailValue
    estimatedDonatedKg += qty * estimateUnitWeightKg(product)
  }

  // 3. Regular Hal-Khata Sales
  let regularUnitsSold = 0
  let regularRevenueBdt = 0
  for (const sale of input.sales) {
    regularUnitsSold += Number(sale.quantity_sold)
    regularRevenueBdt += Number(sale.total_amount)
  }

  // 4. Confirmed Expired Write-Offs
  const discardedActions = input.riskActions.filter((a) => a.action_type === 'discarded_expired')
  let expiredWriteOffUnits = 0
  let expiredWriteOffCostBdt = 0
  for (const act of discardedActions) {
    const qty = Number(act.quantity_flagged)
    const batch = batchMap.get(act.batch_id)
    expiredWriteOffUnits += qty
    expiredWriteOffCostBdt += qty * Number(batch?.cost_price_per_unit ?? 0)
  }

  const totalTrackedUnits =
    regularUnitsSold + discountedUnitsRescued + donatedUnitsCollected + expiredWriteOffUnits

  const pct = (units: number) =>
    totalTrackedUnits > 0 ? Math.round((units / totalTrackedUnits) * 100) : 0

  const channelBreakdown: ChannelBreakdownItem[] = [
    {
      key: 'regular_sales',
      label: 'Regular Hal-Khata Sales',
      units: Number(regularUnitsSold.toFixed(2)),
      amountBdt: Number(regularRevenueBdt.toFixed(2)),
      amountLabel: 'Revenue',
      sharePct: pct(regularUnitsSold),
      barColorClass: 'bg-sky-500',
    },
    {
      key: 'discount_rescues',
      label: 'Discount Marketplace Rescues',
      units: Number(discountedUnitsRescued.toFixed(2)),
      amountBdt: Number(shopRecoveryRevenueBdt.toFixed(2)),
      amountLabel: 'Recovered',
      sharePct: pct(discountedUnitsRescued),
      barColorClass: 'bg-emerald-500',
    },
    {
      key: 'food_donations',
      label: 'Verified Food Bank Donations',
      units: Number(donatedUnitsCollected.toFixed(2)),
      amountBdt: Number(donatedRetailValueBdt.toFixed(2)),
      amountLabel: 'Est. Value',
      sharePct: pct(donatedUnitsCollected),
      barColorClass: 'bg-teal-600',
    },
    {
      key: 'expired_writeoffs',
      label: 'Logged Expired Write-Offs',
      units: Number(expiredWriteOffUnits.toFixed(2)),
      amountBdt: Number(expiredWriteOffCostBdt.toFixed(2)),
      amountLabel: 'Cost Loss',
      sharePct: pct(expiredWriteOffUnits),
      barColorClass: 'bg-rose-500',
    },
  ]

  return {
    discountedUnitsRescued: Number(discountedUnitsRescued.toFixed(2)),
    discountedOrdersCompletedCount: pickedUpOrders.length,
    customerMoneySavedBdt: Number(customerMoneySavedBdt.toFixed(2)),
    shopRecoveryRevenueBdt: Number(shopRecoveryRevenueBdt.toFixed(2)),

    donatedUnitsCollected: Number(donatedUnitsCollected.toFixed(2)),
    donationCollectionsCount: collectedClaims.length,
    donatedRetailValueBdt: Number(donatedRetailValueBdt.toFixed(2)),

    regularUnitsSold: Number(regularUnitsSold.toFixed(2)),
    regularSalesCount: input.sales.length,
    regularRevenueBdt: Number(regularRevenueBdt.toFixed(2)),

    expiredWriteOffUnits: Number(expiredWriteOffUnits.toFixed(2)),
    expiredWriteOffCount: discardedActions.length,
    expiredWriteOffCostBdt: Number(expiredWriteOffCostBdt.toFixed(2)),

    estimatedDiscountKg: Number(estimatedDiscountKg.toFixed(2)),
    estimatedDonatedKg: Number(estimatedDonatedKg.toFixed(2)),
    estimatedWastePreventedKg: Number((estimatedDiscountKg + estimatedDonatedKg).toFixed(2)),

    totalTrackedUnits: Number(totalTrackedUnits.toFixed(2)),
    channelBreakdown,
  }
}
