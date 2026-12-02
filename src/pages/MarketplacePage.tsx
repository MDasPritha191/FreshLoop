import { ShoppingBag, Store } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import type { Shop } from '../types/database'

/**
 * Smart Discount Marketplace page.
 * Stage 2 shows real participating shops and authenticated user status; discount listings arrive in Stage 5.
 */
export function MarketplacePage() {
  const { user, profile } = useAuth()
  const [shops, setShops] = useState<Shop[]>([])
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null)

  useEffect(() => {
    const client = supabase
    if (!client || !user) return

    let active = true
    void client
      .from('shops')
      .select('*')
      .eq('status', 'active')
      .order('name', { ascending: true })
      .then(({ data }) => {
        if (!active) return
        setShops((data as Shop[] | null) ?? [])
        setLoadedForUserId(user.id)
      })

    return () => {
      active = false
    }
  }, [user])

  const loadingShops = Boolean(supabase && user && loadedForUserId !== user.id)

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShoppingBag className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Smart Discount Marketplace</h1>
            <p className="text-sm text-slate-600">
              {profile
                ? `Signed in as ${profile.full_name || profile.email} (${profile.role}). Near-expiry discounted items and reservations go live in Stage 5.`
                : 'Sign in as a Customer to browse participating shops and reserve near-expiry discounts in Stage 5.'}
            </p>
          </div>
        </div>

        {!user && (
          <Link
            to="/auth"
            className="mt-4 inline-flex rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Sign In / Create Customer Account
          </Link>
        )}
      </div>

      {user && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <Store className="h-5 w-5 text-emerald-700" />
            <h2 className="text-lg font-semibold text-slate-900">
              Active Participating Shops ({shops.length})
            </h2>
          </div>

          {loadingShops ? (
            <p className="mt-3 text-sm text-slate-500">Loading active shops...</p>
          ) : shops.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No active shops registered yet. Shopkeepers can register a shop from the Shop
              Hal-Khata page.
            </p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shops.map((shop) => (
                <div
                  key={shop.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"
                >
                  <p className="font-semibold text-slate-900">{shop.name}</p>
                  <p className="mt-1 text-slate-600">{shop.area}</p>
                  <p className="text-xs text-slate-500">{shop.address}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
