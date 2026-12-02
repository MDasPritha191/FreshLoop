import type { ReactNode } from 'react'
import { Navbar } from './Navbar'

interface LayoutProps {
  children: ReactNode
}

/**
 * Shared application shell wrapping every route with navigation and footer.
 */
export function Layout({ children }: LayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6">
          <p>FreshLoop · Aethermind 2026 · Smart Food Waste Prevention for Bangladesh</p>
          <p>Stage 2 · Supabase Auth &amp; Role Verification · Currency: BDT (৳)</p>
        </div>
      </footer>
    </div>
  )
}
