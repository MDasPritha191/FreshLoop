import {
  Clock,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Settings,
  ShoppingCart,
  Sprout,
  Star,
  Store,
  Tag,
  X,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { NotificationDrawer } from '../../features/notifications/NotificationDrawer'

export type SellerSectionKey =
  | 'dashboard'
  | 'stock'
  | 'expiring'
  | 'deals'
  | 'donations'
  | 'orders'
  | 'sale'
  | 'store'
  | 'reviews'
  | 'settings'

interface NavGroup {
  group: string
  items: { key: SellerSectionKey; label: string; icon: typeof LayoutDashboard }[]
}

const SELLER_GROUPS: NavGroup[] = [
  {
    group: 'Overview',
    items: [{ key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    group: 'Inventory',
    items: [
      { key: 'stock', label: 'My Stock', icon: Package },
      { key: 'expiring', label: 'Expiring Soon', icon: Clock },
    ],
  },
  {
    group: 'Marketplace',
    items: [
      { key: 'deals', label: 'Selling Posts', icon: Tag },
      { key: 'donations', label: 'Donations', icon: HeartHandshake },
    ],
  },
  {
    group: 'Business',
    items: [
      { key: 'orders', label: 'Orders', icon: ReceiptText },
      { key: 'sale', label: 'POS / Quick Sale', icon: ShoppingCart },
      { key: 'store', label: 'My Store', icon: Store },
      { key: 'reviews', label: 'Reviews', icon: Star },
    ],
  },
]

/**
 * Organized business management shell for Sellers (collapsible desktop sidebar + mobile drawer).
 */
export function SellerSidebar({ children }: { children: ReactNode }) {
  const { profile, shopMembership, signOut } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false)
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()

  const activeSection = (searchParams.get('tab') as SellerSectionKey) || 'dashboard'
  const isShopRoute = location.pathname === '/shop'

  const goToSection = (key: SellerSectionKey) => {
    setMobileDrawerOpen(false)
    navigate(key === 'dashboard' ? '/shop' : `/shop?tab=${key}`)
  }

  const handleSignOut = async () => {
    setMobileDrawerOpen(false)
    await signOut()
    navigate('/auth')
  }

  const renderNavContent = (isCompact: boolean) => (
    <div className="flex h-full flex-col justify-between p-3">
      <div className="space-y-5">
        {/* Brand */}
        <div className="flex items-center justify-between px-2 pt-1">
          <Link to="/shop" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E85040] text-white">
              <Sprout className="h-5 w-5" />
            </span>
            {!isCompact && (
              <div className="min-w-0">
                <span className="block text-base font-bold text-[#1C2434]">FreshLoop</span>
                <span className="block truncate text-[11px] font-medium text-[#687181]">
                  Seller Studio
                </span>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434] lg:inline-flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Grouped Links */}
        <nav aria-label="Seller workspace navigation" className="space-y-4">
          {SELLER_GROUPS.map((grp) => (
            <div key={grp.group} className="space-y-1">
              {!isCompact && (
                <p className="px-2.5 text-[11px] font-semibold tracking-wider text-[#687181] uppercase">
                  {grp.group}
                </p>
              )}
              {grp.items.map((item) => {
                const Icon = item.icon
                const active = isShopRoute && activeSection === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => goToSection(item.key)}
                    title={isCompact ? item.label : undefined}
                    className={`flex min-h-[42px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#FDECE7] font-semibold text-[#C63D30]'
                        : 'text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]'
                    } ${isCompact ? 'justify-center px-0' : ''}`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    {!isCompact && <span className="truncate">{item.label}</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Account Footer */}
      <div className="space-y-1 border-t border-[#E5E7EB] pt-3">
        {!isCompact && (
          <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-[#687181] uppercase">
            Account
          </p>
        )}
        <button
          type="button"
          onClick={() => goToSection('settings')}
          title={isCompact ? 'Settings' : undefined}
          className={`flex min-h-[42px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-sm font-medium transition-colors ${
            isShopRoute && activeSection === 'settings'
              ? 'bg-[#FDECE7] font-semibold text-[#C63D30]'
              : 'text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]'
          } ${isCompact ? 'justify-center px-0' : ''}`}
        >
          <Settings className="h-[18px] w-[18px] shrink-0" />
          {!isCompact && <span>Settings</span>}
        </button>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          title={isCompact ? 'Logout' : undefined}
          className={`flex min-h-[42px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-sm font-semibold text-[#B91C1C] hover:bg-red-50 ${
            isCompact ? 'justify-center px-0' : ''
          }`}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" />
          {!isCompact && <span>Logout</span>}
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-[#F8F9FC] text-[#1C2434]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-[#E5E7EB] bg-white transition-all lg:block ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">{renderNavContent(collapsed)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-[#1C2434]/40 lg:hidden"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <aside
            className="h-full w-72 overflow-y-auto bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-end px-3 pt-3">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close seller navigation"
                className="rounded-lg p-2 text-[#687181]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavContent(false)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open seller menu"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white text-[#1C2434] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#1C2434]">
                  {shopMembership?.shop.name || 'Seller Workspace'}
                </p>
                <p className="truncate text-xs text-[#687181]">
                  {shopMembership?.shop.area
                    ? `${shopMembership.shop.area} · ${profile?.full_name || profile?.email}`
                    : profile?.email}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <NotificationDrawer />
              <Link
                to="/marketplace"
                className="hidden rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC] sm:inline-flex"
              >
                Live Marketplace
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  )
}
