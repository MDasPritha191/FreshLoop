import type { Review } from '../../types/database'

export interface RatingSummary {
  average: number
  count: number
}

/**
 * Aggregates average star rating and review count keyed by target entity ID.
 */
export function buildShopRatingMap(reviews: Review[]): Record<string, RatingSummary> {
  const buckets: Record<string, { total: number; count: number }> = {}
  for (const r of reviews) {
    if (r.target_type !== 'shop' || !r.target_shop_id) continue
    const cur = buckets[r.target_shop_id] ?? { total: 0, count: 0 }
    cur.total += Number(r.rating)
    cur.count += 1
    buckets[r.target_shop_id] = cur
  }

  const out: Record<string, RatingSummary> = {}
  for (const [id, b] of Object.entries(buckets)) {
    out[id] = {
      average: Number((b.total / b.count).toFixed(1)),
      count: b.count,
    }
  }
  return out
}

/**
 * Aggregates average star rating and review count keyed by verified food bank ID.
 */
export function buildFoodBankRatingMap(reviews: Review[]): Record<string, RatingSummary> {
  const buckets: Record<string, { total: number; count: number }> = {}
  for (const r of reviews) {
    if (r.target_type !== 'food_bank' || !r.target_food_bank_id) continue
    const cur = buckets[r.target_food_bank_id] ?? { total: 0, count: 0 }
    cur.total += Number(r.rating)
    cur.count += 1
    buckets[r.target_food_bank_id] = cur
  }

  const out: Record<string, RatingSummary> = {}
  for (const [id, b] of Object.entries(buckets)) {
    out[id] = {
      average: Number((b.total / b.count).toFixed(1)),
      count: b.count,
    }
  }
  return out
}
