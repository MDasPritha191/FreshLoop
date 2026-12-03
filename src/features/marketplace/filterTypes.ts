import type { MeasurementKind } from './weightPricingUtils'

export type SortKey =
  | 'recommended'
  | 'price_low'
  | 'price_high'
  | 'expiring_soon'
  | 'highest_discount'
  | 'highest_rated'
  | 'newly_added'

export type ExpirationPreset =
  | 'any'
  | 'today'
  | '3d'
  | '7d'
  | '15d'
  | '30d'
  | 'custom'

export interface MarketplaceFilterState {
  categoryId: string
  shopId: string
  minRating: number
  minDiscount: number
  measurementKind: 'all' | MeasurementKind
  priceMin: string
  priceMax: string
  expirationPreset: ExpirationPreset
  expiryFrom: string
  expiryTo: string
  sortBy: SortKey
}

export const DEFAULT_FILTER_STATE: MarketplaceFilterState = {
  categoryId: 'all',
  shopId: 'all',
  minRating: 0,
  minDiscount: 0,
  measurementKind: 'all',
  priceMin: '',
  priceMax: '',
  expirationPreset: 'any',
  expiryFrom: '',
  expiryTo: '',
  sortBy: 'recommended',
}
