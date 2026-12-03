import { createContext } from 'react'
import type { PurchaseInputMode } from '../features/marketplace/weightPricingUtils'

export interface BasketItem {
  listingId: string
  shopId: string
  shopName: string
  shopArea: string
  productName: string
  productSpec: string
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

export interface CartContextValue {
  items: BasketItem[]
  itemCount: number
  totalPayable: number
  totalOriginal: number
  totalSavings: number
  totalGrams: number
  upsertItem: (item: BasketItem) => void
  removeItem: (listingId: string) => void
  clearBasket: () => void
}

export const CartContext = createContext<CartContextValue | undefined>(undefined)
