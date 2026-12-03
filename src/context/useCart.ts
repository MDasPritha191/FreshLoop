import { useContext } from 'react'
import { CartContext, type CartContextValue } from './cartStore'

/**
 * Hook to access and modify the customer's active shopping basket.
 */
export function useCart(): CartContextValue {
  const ctx = useContext(CartContext)
  if (!ctx) {
    throw new Error('useCart must be used inside a CartProvider')
  }
  return ctx
}
