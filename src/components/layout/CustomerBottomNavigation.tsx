import {
  Compass,
  HeartHandshake,
  Home,
  LogOut,
  ReceiptText,
  ShoppingCart,
  Star,
  User as UserIcon,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { useCart } from '../../context/useCart'
import { formatBdt } from '../../features/halkhata/halkhataUtils'

/**
 * Fixed mobile bottom navigation + sticky View Cart bar inspired by modern food apps.
 */
export function CustomerBottomNavigation({
  variant = 'customer',
}: {
  variant?: 'customer' | 'organization'
}) {
  const { user, profile, foodBank, signOut } = useAuth()
  const { totalCount, totalPayable, itemCount, openCart } = useCart()
  const [accountSheetOpen, setAccountSheetOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  const navItems =
    variant === 'organization'
      ? [
          { label: 'Home', to: '/', icon: Home },
          { label: 'Donations', to: '/redistribution', icon: HeartHandshake },
          { label: 'Orders', to: '/orders', icon: ReceiptText },
        ]
      : [
          { label: 'Home', to: '/', icon: Home },
          { label: 'Explore', to: '/marketplace', icon: Compass },
          { label: 'Orders', to: '/orders', icon: ReceiptText },
        ]

  const isActive = (to: string) => {
    if (to === '/') return location.pathname === '/'
    return location.pathname === to || location.pathname.startsWith(`${to}/`)
  }

  const handleSignOut = async () => {
    setAccountSheetOpen(false)
    await signOut()
    navigate('/auth')
  }

  return (
    <>
      {/* Sticky Mobile View Cart Strip */}
      {totalCount > 0 && (
        <div className="fixed inset-x-3 bottom-[72px] z-30 md:hidden">
          <button
            type="button"
            onClick={openCart}
            className="flex min-h-[48px] w-full items-center justify-between rounded-2xl bg-[#E85040] px-4 py-2.5 text-white shadow-lg hover:bg-[#C63D30]"
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold">
              <ShoppingCart className="h-4 w-4" />
              <span>
                {totalCount} item{totalCount > 1 ? 's' : ''}
                {itemCount > 0 ? ` · ${formatBdt(totalPayable)}` : ' · FREE'}
              </span>
            </span>
            <span className="text-xs font-bold tracking-wide uppercase">View Cart →</span>
          </button>
        </div>
      )}

      {/* Bottom Tab Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7EB] bg-white/95 backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = isActive(item.to)
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium ${
                  active ? 'font-semibold text-[#E85040]' : 'text-[#687181]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}

          {user && profile ? (
            <button
              type="button"
              onClick={() => setAccountSheetOpen(true)}
              className={`flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium ${
                accountSheetOpen ? 'font-semibold text-[#E85040]' : 'text-[#687181]'
              }`}
            >
              <UserIcon className="h-5 w-5" />
              <span>Account</span>
            </button>
          ) : (
            <Link
              to="/auth"
              className="flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium text-[#687181]"
            >
              <UserIcon className="h-5 w-5" />
              <span>Sign In</span>
            </Link>
          )}
        </div>
      </nav>

      {/* Mobile Account Sheet */}
      {accountSheetOpen && user && profile && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-[#1C2434]/40 md:hidden"
          onClick={() => setAccountSheetOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white p-5 pb-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
              <div>
                <p className="text-base font-bold text-[#1C2434]">
                  {foodBank?.organization_name || profile.full_name || profile.email}
                </p>
                <p className="text-xs text-[#687181] capitalize">
                  {profile.role.replace('_', ' ')} · {profile.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccountSheetOpen(false)}
                aria-label="Close account sheet"
                className="rounded-lg p-2 text-[#687181]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 space-y-1">
              <Link
                to="/stores"
                onClick={() => setAccountSheetOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium text-[#1C2434] hover:bg-[#F8F9FC]"
              >
                Browse Stores
              </Link>
              <Link
                to="/marketplace"
                onClick={() => setAccountSheetOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium text-[#1C2434] hover:bg-[#F8F9FC]"
              >
                Discount Marketplace
              </Link>
              <Link
                to="/reviews"
                onClick={() => setAccountSheetOpen(false)}
                className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-medium text-[#1C2434] hover:bg-[#F8F9FC]"
              >
                <Star className="h-4 w-4 text-[#F59E0B]" />
                Reviews &amp; Trust Ratings
              </Link>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold text-[#B91C1C] hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
