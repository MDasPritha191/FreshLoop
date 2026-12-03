import { LogOut, ShieldCheck, Sprout } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { CartDrawer } from '../../features/marketplace/CartDrawer'
import { NotificationDrawer } from '../../features/notifications/NotificationDrawer'
import { CustomerBottomNavigation } from './CustomerBottomNavigation'
import { CustomerHeader } from './CustomerHeader'
import { OrganizationNavigation } from './OrganizationNavigation'
import { SellerSidebar } from './SellerSidebar'

interface LayoutProps {
  children: ReactNode
}

/**
 * Role-segmented application shell:
 * - Customer / Guest -> Consumer food marketplace header + mobile bottom nav + CartDrawer
 * - Organization (food_bank) -> Consumer marketplace header with Donations focus + mobile bottom nav
 * - Seller (shopkeeper) -> Dedicated Business Management Sidebar + utility header
 * - Admin -> Clean moderation top header
 */
export function Layout({ children }: LayoutProps) {
  const { user, profile, shopMembership, signOut } = useAuth()
  const navigate = useNavigate()

  if (profile?.role === 'shopkeeper' && shopMembership?.shop) {
    return <SellerSidebar>{children}</SellerSidebar>
  }

  if (profile?.role === 'admin') {
    return (
      <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#F8F9FC] text-[#1C2434]">
        <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <Link to="/admin" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#E85040] text-white">
                <Sprout className="h-5 w-5" />
              </span>
              <span className="text-lg font-bold text-[#1C2434]">FreshLoop Admin</span>
            </Link>

            <div className="flex items-center gap-2.5">
              <Link
                to="/marketplace"
                className="rounded-[10px] px-3 py-2 text-xs font-semibold text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]"
              >
                Marketplace
              </Link>
              <Link
                to="/reviews"
                className="rounded-[10px] px-3 py-2 text-xs font-semibold text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]"
              >
                Reviews
              </Link>
              <NotificationDrawer />
              <span className="hidden items-center gap-1 rounded-full bg-[#FDECE7] px-2.5 py-1 text-xs font-semibold text-[#C63D30] sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin
              </span>
              <button
                type="button"
                onClick={async () => {
                  await signOut()
                  navigate('/auth')
                }}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1360px] min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    )
  }

  const isOrganization = Boolean(user && profile?.role === 'food_bank')

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#F8F9FC] text-[#1C2434]">
      {isOrganization ? <OrganizationNavigation /> : <CustomerHeader />}

      <main className="mx-auto w-full max-w-[1360px] min-w-0 flex-1 px-4 py-6 pb-28 sm:px-6 md:pb-10 lg:px-8">
        {children}
      </main>

      <footer className="hidden border-t border-[#E5E7EB] bg-white md:block">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-[#687181] sm:px-6 lg:px-8">
          <p>FreshLoop · Smarter savings &amp; surplus food redistribution</p>
          <p>Currency: BDT (৳) · Trust &amp; Food Safety</p>
        </div>
      </footer>

      <CustomerBottomNavigation variant={isOrganization ? 'organization' : 'customer'} />
      <CartDrawer />
    </div>
  )
}
