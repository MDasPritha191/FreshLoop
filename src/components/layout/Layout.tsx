import type { ReactNode } from 'react'
import { Navbar } from './Navbar'

interface LayoutProps {
  children: ReactNode
}

/**
 * Shared clean application shell with responsive top navigation and minimal footer.
 */
export function Layout({ children }: LayoutProps) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-slate-50/70 text-slate-900">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6">
          <p>FreshLoop · Smarter grocery savings &amp; surplus food redistribution</p>
          <p>Currency: BDT (৳) · SDG 12.3 &amp; SDG 2.1</p>
        </div>
      </footer>
    </div>
  )
}
