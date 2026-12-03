import { createContext } from 'react'

export type ToastVariant = 'default' | 'coral' | 'error'

export interface ToastMessage {
  id: string
  title: string
  description?: string
  variant?: ToastVariant
}

export interface ToastContextValue {
  showToast: (toast: Omit<ToastMessage, 'id'>) => void
}

export const ToastContext = createContext<ToastContextValue | undefined>(undefined)
