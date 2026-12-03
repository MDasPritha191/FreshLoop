import { createContext } from 'react'
import type { PurchaseInputMode } from '../features/marketplace/weightPricingUtils'

export interface BasketItem {
  listingId: string
  shopId: string
  shopName: string
  shopArea: string
  productName: string
  productSpec: string
  categoryName?: string
  unit: string
  packageSize: number
  packageUnit: string
  discountedUnitPrice: number
  originalUnitPrice: number
  maxAvailableUnits: number
  pickupDeadline: string
  inputMode: PurchaseInputMode
  rawInput: string
  quantityUnits: number
  grams: number | null
  totalPrice: number
  originalTotalPrice: number
  savingsAmount: number
}

export interface DonationBasketItem {
  offerId: string
  shopId: string
  shopName: string
  shopArea: string
  productName: string
  productSpec: string
  categoryName?: string
  unit: string
  packageSize: number
  packageUnit: string
  quantityUnits: number
  grams: number | null
  maxAvailableUnits: number
  collectionDeadline: string
  pickupNote: string
}

export interface CartContextValue {
  items: BasketItem[]
  donationItems: DonationBasketItem[]
  itemCount: number
  donationCount: number
  totalCount: number
  totalPayable: number
  totalOriginal: number
  totalSavings: number
  totalGrams: number
  isDrawerOpen: boolean
  openCart: () => void
  closeCart: () => void
  upsertItem: (item: BasketItem) => void
  removeItem: (listingId: string) => void
  upsertDonationItem: (item: DonationBasketItem) => void
  removeDonationItem: (offerId: string) => void
  clearBasket: () => void
  clearDonationBasket: () => void
}

export const CartContext = createContext<CartContextValue | undefined>(undefined)
