import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { roundTo2 } from '../features/marketplace/weightPricingUtils'
import { CartContext, type BasketItem, type CartContextValue } from './cartStore'
import { useAuth } from './useAuth'

function readStoredBasket(storageKey: string): BasketItem[] {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as BasketItem[]) : []
  } catch {
    return []
  }
}

function writeStoredBasket(storageKey: string, items: BasketItem[]): void {
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(storageKey)
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(items))
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function CartStateHolder({
  storageKey,
  children,
}: {
  storageKey: string
  children: ReactNode
}) {
  const [items, setItems] = useState<BasketItem[]>(() => readStoredBasket(storageKey))

  const upsertItem = useCallback(
    (item: BasketItem) => {
      setItems((prev) => {
        const exists = prev.some((i) => i.listingId === item.listingId)
        const next = exists
          ? prev.map((i) => (i.listingId === item.listingId ? item : i))
          : [...prev, item]
        writeStoredBasket(storageKey, next)
        return next
      })
    },
    [storageKey],
  )

  const removeItem = useCallback(
    (listingId: string) => {
      setItems((prev) => {
        const next = prev.filter((i) => i.listingId !== listingId)
        writeStoredBasket(storageKey, next)
        return next
      })
    },
    [storageKey],
  )

  const clearBasket = useCallback(() => {
    setItems([])
    writeStoredBasket(storageKey, [])
  }, [storageKey])

  const value = useMemo<CartContextValue>(() => {
    const totalPayable = roundTo2(items.reduce((sum, i) => sum + Number(i.totalPrice), 0))
    const totalOriginal = roundTo2(items.reduce((sum, i) => sum + Number(i.originalTotalPrice), 0))
    const totalSavings = roundTo2(items.reduce((sum, i) => sum + Number(i.savingsAmount), 0))
    const totalGrams = Math.round(items.reduce((sum, i) => sum + Number(i.grams ?? 0), 0))
    return {
      items,
      itemCount: items.length,
      totalPayable,
      totalOriginal,
      totalSavings,
      totalGrams,
      upsertItem,
      removeItem,
      clearBasket,
    }
  }, [clearBasket, items, removeItem, upsertItem])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

/**
 * Customer shopping basket provider scoped per signed-in user.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const storageKey = user ? `freshloop_basket_${user.id}` : 'freshloop_basket_guest'
  return (
    <CartStateHolder key={storageKey} storageKey={storageKey}>
      {children}
    </CartStateHolder>
  )
}
