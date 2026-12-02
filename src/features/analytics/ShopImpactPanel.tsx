import type {
  BatchRiskAction,
  DiscountListing,
  DiscountOrder,
  DonationClaim,
  DonationOffer,
  InventoryBatch,
  Product,
  SalesTransaction,
  Shop,
} from '../../types/database'
import { ImpactSummaryView } from './ImpactSummaryView'
import { computeImpactMetrics } from './impactAnalytics'

interface ShopImpactPanelProps {
  shop: Shop
  products: Product[]
  batches: InventoryBatch[]
  sales: SalesTransaction[]
  discountListings: DiscountListing[]
  discountOrders: DiscountOrder[]
  donationOffers: DonationOffer[]
  donationClaims: DonationClaim[]
  riskActions: BatchRiskAction[]
}

/**
 * Shopkeeper Impact Analytics tab showing verified actuals vs. clearly labeled estimates for this shop.
 */
export function ShopImpactPanel({
  shop,
  products,
  batches,
  sales,
  discountListings,
  discountOrders,
  donationOffers,
  donationClaims,
  riskActions,
}: ShopImpactPanelProps) {
  const metrics = computeImpactMetrics({
    products,
    batches,
    sales,
    discountListings,
    discountOrders,
    donationOffers,
    donationClaims,
    riskActions,
  })

  return (
    <ImpactSummaryView
      title={`${shop.name} — Impact & Recovery Analytics`}
      subtitle="Live figures computed strictly from your shop's confirmed transactions, picked-up deals, collected donations, and logged write-offs."
      metrics={metrics}
    />
  )
}
