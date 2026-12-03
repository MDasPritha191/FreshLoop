import { useContext } from 'react'
import { ToastContext, type ToastContextValue } from './toastStore'

/**
 * Displays compact transient feedback notifications.
 */
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used inside a ToastProvider')
  }
  return ctx
}
