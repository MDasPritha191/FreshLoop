import {
  Bell,
  ChevronDown,
  LogOut,
  Search,
  ShoppingCart,
  Sprout,
  Star,
  User as UserIcon,
  X,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { useCart } from '../../context/useCart'
import { NotificationDrawer } from '../../features/notifications/NotificationDrawer'

const CUSTOMER_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Explore', to: '/marketplace' },
  { label: 'Stores', to: '/stores' },
  { label: 'My Orders', to: '/orders' },
]

/**
 * Consumer-facing sticky header inspired by modern food delivery marketplaces.
 */
export function CustomerHeader() {
  const { user, profile, signOut } = useAuth()
  const { totalCount, openCart } = useCart()
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()

  const isActive = (to: string) => {
    if (to === '/') return location.pathname === '/'
    return location.pathname === to || location.pathname.startsWith(`${to}/`)
  }

  const handleSearch = (e: FormEvent) => {
    e.preventDefault()
    const q = searchText.trim()
    setSearchOpen(false)
    navigate(q ? `/marketplace?q=${encodeURIComponent(q)}` : '/marketplace')
  }

  const handleSignOut = async () => {
    setProfileMenuOpen(false)
    await signOut()
    navigate('/auth')
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Left: Logo + Core Customer Navigation */}
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#E85040] text-white">
              <Sprout className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold tracking-tight text-[#1C2434]">FreshLoop</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Customer navigation">
            {CUSTOMER_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={() =>
                  `rounded-[10px] px-3.5 py-2 text-sm font-medium transition-colors ${
                    isActive(item.to)
                      ? 'bg-[#FDECE7] font-semibold text-[#C63D30]'
                      : 'text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Right: Search, Notifications, Cart, Profile */}
        <div className="flex items-center gap-2">
          <form onSubmit={handleSearch} className="relative hidden lg:block">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687181]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search products or stores"
              className="h-10 w-60 rounded-[10px] border border-[#E5E7EB] bg-[#F8F9FC] pr-3 pl-9 text-sm text-[#1C2434] placeholder:text-[#687181] focus:border-[#E85040] focus:bg-white focus:outline-none"
            />
          </form>

          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-label="Search products or stores"
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white text-[#1C2434] hover:bg-[#F8F9FC] lg:hidden"
          >
            {searchOpen ? <X className="h-[18px] w-[18px]" /> : <Search className="h-[18px] w-[18px]" />}
          </button>

          {user && profile ? (
            <NotificationDrawer />
          ) : (
            <Link
              to="/reviews"
              aria-label="Reviews"
              className="hidden h-10 items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC] sm:inline-flex"
            >
              <Bell className="h-4 w-4 text-[#E85040]" />
              Reviews
            </Link>
          )}

          <button
            type="button"
            onClick={openCart}
            aria-label={`Open shopping cart (${totalCount} items)`}
            className="relative inline-flex h-10 items-center gap-2 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm font-semibold text-[#1C2434] hover:border-[#E85040]/40 hover:bg-[#FDECE7]/30"
          >
            <ShoppingCart className="h-[18px] w-[18px] text-[#E85040]" />
            <span className="hidden sm:inline">Cart</span>
            {totalCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E85040] px-1.5 text-[11px] font-bold text-white">
                {totalCount}
              </span>
            )}
          </button>

          {user && profile ? (
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-expanded={profileMenuOpen}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FDECE7] text-[#C63D30]">
                  <UserIcon className="h-3.5 w-3.5" />
                </span>
                <span className="max-w-[110px] truncate">
                  {profile.full_name || profile.email}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[#687181]" />
              </button>

              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setProfileMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute top-12 right-0 z-50 w-56 rounded-2xl border border-[#E5E7EB] bg-white p-2 shadow-xl">
                    <div className="border-b border-[#E5E7EB] px-3 py-2">
                      <p className="truncate text-xs font-bold text-[#1C2434]">
                        {profile.full_name || profile.email}
                      </p>
                      <p className="truncate text-[11px] text-[#687181]">{profile.email}</p>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      <Link
                        to="/orders"
                        onClick={() => setProfileMenuOpen(false)}
                        className="block rounded-xl px-3 py-2 text-xs font-medium text-[#1C2434] hover:bg-[#F8F9FC]"
                      >
                        My Orders
                      </Link>
                      <Link
                        to="/reviews"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#1C2434] hover:bg-[#F8F9FC]"
                      >
                        <Star className="h-3.5 w-3.5 text-[#F59E0B]" />
                        Store &amp; Product Reviews
                      </Link>
                      <Link
                        to="/redistribution"
                        onClick={() => setProfileMenuOpen(false)}
                        className="block rounded-xl px-3 py-2 text-xs font-medium text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]"
                      >
                        Food Banks Directory
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#B91C1C] hover:bg-red-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <Link
              to="/auth"
              className="hidden min-h-[40px] items-center rounded-[10px] bg-[#E85040] px-4 py-2 text-sm font-semibold text-white hover:bg-[#C63D30] md:inline-flex"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>

      {/* Expandable Search on Mobile/Tablet */}
      {searchOpen && (
        <div className="border-t border-[#E5E7EB] bg-white px-4 py-3 lg:hidden">
          <form onSubmit={handleSearch} className="relative flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687181]" />
              <input
                type="text"
                autoFocus
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search products or stores"
                className="h-11 w-full rounded-[10px] border border-[#E5E7EB] bg-[#F8F9FC] pr-3 pl-9 text-sm text-[#1C2434] focus:border-[#E85040] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30]"
            >
              Go
            </button>
          </form>
        </div>
      )}
    </header>
  )
}
