import { LogOut, Menu, ShoppingBasket, Sprout, X } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { useCart } from '../../context/useCart'
import type { UserRole } from '../../types/database'

interface NavItem {
  label: string
  to: string
}

function getNavItemsForRole(role: UserRole | undefined): NavItem[] {
  switch (role) {
    case 'customer':
      return [
        { label: 'Marketplace', to: '/marketplace' },
        { label: 'Reservations', to: '/marketplace?tab=reservations' },
        { label: 'Food Banks', to: '/redistribution' },
        { label: 'Reviews', to: '/reviews' },
      ]
    case 'shopkeeper':
      return [
        { label: 'My Shop', to: '/shop' },
        { label: 'Marketplace', to: '/marketplace' },
        { label: 'Redistribution', to: '/redistribution' },
        { label: 'Reviews', to: '/reviews' },
      ]
    case 'food_bank':
      return [
        { label: 'Food Redistribution', to: '/redistribution' },
        { label: 'Marketplace', to: '/marketplace' },
        { label: 'Reviews', to: '/reviews' },
      ]
    case 'admin':
      return [
        { label: 'Admin', to: '/admin' },
        { label: 'Marketplace', to: '/marketplace' },
        { label: 'Redistribution', to: '/redistribution' },
        { label: 'Reviews', to: '/reviews' },
      ]
    default:
      return [
        { label: 'Home', to: '/' },
        { label: 'Marketplace', to: '/marketplace' },
        { label: 'Food Banks', to: '/redistribution' },
        { label: 'Reviews', to: '/reviews' },
      ]
  }
}

/**
 * Clean role-aware top navigation bar with live basket indicator for customers.
 */
export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { user, profile, signOut } = useAuth()
  const { itemCount } = useCart()
  const navigate = useNavigate()
  const location = useLocation()

  const navItems = getNavItemsForRole(profile?.role)
  const showBasketPill = !profile || profile.role === 'customer'

  const isNavItemActive = (to: string): boolean => {
    const currentFull = `${location.pathname}${location.search}`
    if (to.includes('?')) {
      return currentFull === to
    }
    if (to === '/marketplace' && location.search.includes('tab=reservations')) {
      return false
    }
    if (to === '/') {
      return location.pathname === '/'
    }
    return location.pathname === to || location.pathname.startsWith(`${to}/`)
  }

  const getLinkClasses = (active: boolean) =>
    `rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
      active
        ? 'bg-emerald-50 font-semibold text-emerald-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`

  const handleSignOut = async () => {
    await signOut()
    setMobileOpen(false)
    navigate('/auth')
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
            <Sprout className="h-5 w-5" />
          </span>
          <span>FreshLoop</span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={() => getLinkClasses(isNavItemActive(item.to))}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          {showBasketPill && itemCount > 0 && (
            <Link
              to="/marketplace?view=basket"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              <ShoppingBasket className="h-4 w-4" />
              <span>Basket ({itemCount})</span>
            </Link>
          )}

          {user && profile ? (
            <>
              <div className="max-w-[170px] text-right text-xs">
                <p className="truncate font-semibold text-slate-900">
                  {profile.full_name || profile.email}
                </p>
                <p className="text-slate-500 capitalize">{profile.role.replace('_', ' ')}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              Sign In
            </Link>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          {showBasketPill && itemCount > 0 && (
            <Link
              to="/marketplace?view=basket"
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800"
              aria-label={`Basket with ${itemCount} items`}
            >
              <ShoppingBasket className="h-4 w-4" />
              <span>{itemCount}</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-xl p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={() => getLinkClasses(isNavItemActive(item.to))}
                onClick={() => setMobileOpen(false)}
              >
                {item.label}
              </NavLink>
            ))}

            {user && profile ? (
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="min-w-0 text-xs">
                  <p className="truncate font-semibold text-slate-900">
                    {profile.full_name || profile.email}
                  </p>
                  <p className="text-slate-500 capitalize">{profile.role.replace('_', ' ')}</p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            ) : (
              <Link
                to="/auth"
                onClick={() => setMobileOpen(false)}
                className="mt-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Sign In
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  )
}
