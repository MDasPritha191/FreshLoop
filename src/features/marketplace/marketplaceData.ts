import { supabase } from '../../lib/supabase'
import type {
  Category,
  DiscountListing,
  DonationOffer,
  InventoryBatch,
  Product,
  Review,
  Shop,
} from '../../types/database'
import { getDaysUntilExpiry } from '../halkhata/halkhataUtils'
import { buildShopRatingMap, type RatingSummary } from '../reviews/reviewUtils'

export interface MarketplaceListingRow extends DiscountListing {
  product: Pick<
    Product,
    'id' | 'name' | 'unit' | 'package_size' | 'package_unit' | 'category_id'
  > | null
  batch: Pick<InventoryBatch, 'id' | 'batch_code' | 'available_quantity' | 'expiry_date' | 'status'> | null
  shop: Pick<Shop, 'id' | 'name' | 'area' | 'address' | 'phone' | 'status'> | null
}

export interface OpenDonationOfferRow extends DonationOffer {
  product: Pick<
    Product,
    'id' | 'name' | 'unit' | 'package_size' | 'package_unit' | 'category_id'
  > | null
  batch: Pick<InventoryBatch, 'id' | 'batch_code' | 'available_quantity' | 'expiry_date' | 'status'> | null
  shop: Pick<Shop, 'id' | 'name' | 'area' | 'address' | 'phone' | 'status'> | null
}

export interface DiscoverySnapshot {
  categories: Category[]
  listings: MarketplaceListingRow[]
  shops: Shop[]
  shopRatings: Record<string, RatingSummary>
  reviews: Review[]
  donationOffers: OpenDonationOfferRow[]
  fetchedAtMs: number
  error: string | null
}

export function unwrapOne<T>(val: T | T[] | null): T | null {
  if (!val) return null
  return Array.isArray(val) ? (val[0] ?? null) : val
}

export function getDealRemainingUnits(deal: MarketplaceListingRow): number {
  if (!deal.batch) return 0
  return Math.min(
    Number(deal.batch.available_quantity),
    Math.max(Number(deal.listed_quantity) - Number(deal.claimed_quantity ?? 0), 0),
  )
}

export function getOfferRemainingUnits(offer: OpenDonationOfferRow): number {
  if (!offer.batch) return 0
  return Math.min(
    Number(offer.batch.available_quantity),
    Math.max(Number(offer.offered_quantity) - Number(offer.claimed_quantity ?? 0), 0),
  )
}

export function filterLiveDeals(
  listings: MarketplaceListingRow[],
  nowMs: number,
): MarketplaceListingRow[] {
  return listings.filter((deal) => {
    if (!deal.product || !deal.batch || !deal.shop) return false
    if (deal.status !== 'active' || deal.shop.status !== 'active' || deal.batch.status !== 'active') {
      return false
    }
    if (getDaysUntilExpiry(deal.batch.expiry_date) < 0) return false
    if (new Date(deal.pickup_deadline).getTime() <= nowMs) return false
    return getDealRemainingUnits(deal) > 0
  })
}

export function filterLiveDonationOffers(
  offers: OpenDonationOfferRow[],
  nowMs: number,
): OpenDonationOfferRow[] {
  return offers.filter((offer) => {
    if (!offer.product || !offer.batch || !offer.shop) return false
    if (offer.status !== 'open' || offer.shop.status !== 'active' || offer.batch.status !== 'active') {
      return false
    }
    if (getDaysUntilExpiry(offer.batch.expiry_date) < 0) return false
    if (new Date(offer.collection_deadline).getTime() <= nowMs) return false
    return getOfferRemainingUnits(offer) > 0
  })
}

/**
 * Loads live marketplace listings, categories, stores, reviews, and optional donation offers.
 */
export async function loadDiscoverySnapshot(options?: {
  includeDonations?: boolean
}): Promise<DiscoverySnapshot> {
  const client = supabase
  if (!client) {
    return {
      categories: [],
      listings: [],
      shops: [],
      shopRatings: {},
      reviews: [],
      donationOffers: [],
      fetchedAtMs: Date.now(),
      error: null,
    }
  }

  const [catRes, listRes, shopRes, revRes, offerRes] = await Promise.all([
    client.from('categories').select('*').order('name', { ascending: true }),
    client
      .from('discount_listings')
      .select(
        '*, product:products(id, name, unit, package_size, package_unit, category_id), batch:inventory_batches(id, batch_code, available_quantity, expiry_date, status), shop:shops(id, name, area, address, phone, status)',
      )
      .eq('status', 'active')
      .order('created_at', { ascending: false }),
    client.from('shops').select('*').eq('status', 'active').order('name', { ascending: true }),
    client.from('reviews').select('*').eq('target_type', 'shop'),
    options?.includeDonations
      ? client
          .from('donation_offers')
          .select(
            '*, product:products(id, name, unit, package_size, package_unit, category_id), batch:inventory_batches(id, batch_code, available_quantity, expiry_date, status), shop:shops(id, name, area, address, phone, status)',
          )
          .eq('status', 'open')
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as OpenDonationOfferRow[], error: null }),
  ])

  const rawListings = (listRes.data ?? []) as Array<
    DiscountListing & {
      product: MarketplaceListingRow['product'] | MarketplaceListingRow['product'][]
      batch: MarketplaceListingRow['batch'] | MarketplaceListingRow['batch'][]
      shop: MarketplaceListingRow['shop'] | MarketplaceListingRow['shop'][]
    }
  >

  const listings: MarketplaceListingRow[] = rawListings.map((row) => ({
    ...row,
    product: unwrapOne(row.product),
    batch: unwrapOne(row.batch),
    shop: unwrapOne(row.shop),
  }))

  const rawOffers = (offerRes.data ?? []) as Array<
    DonationOffer & {
      product: OpenDonationOfferRow['product'] | OpenDonationOfferRow['product'][]
      batch: OpenDonationOfferRow['batch'] | OpenDonationOfferRow['batch'][]
      shop: OpenDonationOfferRow['shop'] | OpenDonationOfferRow['shop'][]
    }
  >

  const donationOffers: OpenDonationOfferRow[] = rawOffers.map((row) => ({
    ...row,
    product: unwrapOne(row.product),
    batch: unwrapOne(row.batch),
    shop: unwrapOne(row.shop),
  }))

  const reviews = (revRes.data as Review[] | null) ?? []
  const shopRatings = buildShopRatingMap(reviews)
  const error = catRes.error?.message ?? listRes.error?.message ?? null

  return {
    categories: (catRes.data as Category[] | null) ?? [],
    listings,
    shops: (shopRes.data as Shop[] | null) ?? [],
    shopRatings,
    reviews,
    donationOffers,
    fetchedAtMs: Date.now(),
    error,
  }
}
