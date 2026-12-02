import type { ReactNode } from 'react'
import { Navbar } from './Navbar'

interface LayoutProps {
  children: ReactNode
}

/**
 * Shared application shell wrapping every route with responsive navigation and footer.
 */
export function Layout({ children }: LayoutProps) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-slate-50 text-slate-900">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-3.5 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6">
          <p>FreshLoop · Aethermind 2026 · Smart Food Waste Prevention for Bangladesh</p>
          <p>SDG 12.3 &amp; SDG 2.1 · Supabase PostgreSQL &amp; RLS · Currency: BDT (৳)</p>
        </div>
      </footer>
    </div>
  )
}
