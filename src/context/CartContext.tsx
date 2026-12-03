import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { roundTo2 } from '../features/marketplace/weightPricingUtils'
import {
  CartContext,
  type BasketItem,
  type CartContextValue,
  type DonationBasketItem,
} from './cartStore'
import { useAuth } from './useAuth'

function readStoredList<T>(storageKey: string): T[] {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function writeStoredList<T>(storageKey: string, items: T[]): void {
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(storageKey)
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(items))
    }
  } catch {
    // Ignore storage quota errors
  }
}

function CartStateHolder({
  paidKey,
  donationKey,
  children,
}: {
  paidKey: string
  donationKey: string
  children: ReactNode
}) {
  const [items, setItems] = useState<BasketItem[]>(() => readStoredList<BasketItem>(paidKey))
  const [donationItems, setDonationItems] = useState<DonationBasketItem[]>(() =>
    readStoredList<DonationBasketItem>(donationKey),
  )
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)

  const openCart = useCallback(() => setIsDrawerOpen(true), [])
  const closeCart = useCallback(() => setIsDrawerOpen(false), [])

  const upsertItem = useCallback(
    (item: BasketItem) => {
      setItems((prev) => {
        const exists = prev.some((i) => i.listingId === item.listingId)
        const next = exists
          ? prev.map((i) => (i.listingId === item.listingId ? item : i))
          : [...prev, item]
        writeStoredList(paidKey, next)
        return next
      })
    },
    [paidKey],
  )

  const removeItem = useCallback(
    (listingId: string) => {
      setItems((prev) => {
        const next = prev.filter((i) => i.listingId !== listingId)
        writeStoredList(paidKey, next)
        return next
      })
    },
    [paidKey],
  )

  const upsertDonationItem = useCallback(
    (item: DonationBasketItem) => {
      setDonationItems((prev) => {
        const exists = prev.some((i) => i.offerId === item.offerId)
        const next = exists
          ? prev.map((i) => (i.offerId === item.offerId ? item : i))
          : [...prev, item]
        writeStoredList(donationKey, next)
        return next
      })
    },
    [donationKey],
  )

  const removeDonationItem = useCallback(
    (offerId: string) => {
      setDonationItems((prev) => {
        const next = prev.filter((i) => i.offerId !== offerId)
        writeStoredList(donationKey, next)
        return next
      })
    },
    [donationKey],
  )

  const clearBasket = useCallback(() => {
    setItems([])
    writeStoredList(paidKey, [])
  }, [paidKey])

  const clearDonationBasket = useCallback(() => {
    setDonationItems([])
    writeStoredList(donationKey, [])
  }, [donationKey])

  const value = useMemo<CartContextValue>(() => {
    const totalPayable = roundTo2(items.reduce((sum, i) => sum + Number(i.totalPrice), 0))
    const totalOriginal = roundTo2(items.reduce((sum, i) => sum + Number(i.originalTotalPrice), 0))
    const totalSavings = roundTo2(items.reduce((sum, i) => sum + Number(i.savingsAmount), 0))
    const totalGrams = Math.round(items.reduce((sum, i) => sum + Number(i.grams ?? 0), 0))
    return {
      items,
      donationItems,
      itemCount: items.length,
      donationCount: donationItems.length,
      totalCount: items.length + donationItems.length,
      totalPayable,
      totalOriginal,
      totalSavings,
      totalGrams,
      isDrawerOpen,
      openCart,
      closeCart,
      upsertItem,
      removeItem,
      upsertDonationItem,
      removeDonationItem,
      clearBasket,
      clearDonationBasket,
    }
  }, [
    clearBasket,
    clearDonationBasket,
    closeCart,
    donationItems,
    isDrawerOpen,
    items,
    openCart,
    removeDonationItem,
    removeItem,
    upsertDonationItem,
    upsertItem,
  ])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

/**
 * Shared shopping & donation basket provider scoped per signed-in user.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const suffix = user ? user.id : 'guest'
  return (
    <CartStateHolder
      key={suffix}
      paidKey={`freshloop_basket_${suffix}`}
      donationKey={`freshloop_donations_${suffix}`}
    >
      {children}
    </CartStateHolder>
  )
}
