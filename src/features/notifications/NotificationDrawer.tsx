import {
  AlertTriangle,
  Bell,
  HeartHandshake,
  ShoppingBag,
  Star,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'
import { addDaysToIso, getLocalTodayIso } from '../halkhata/halkhataUtils'

interface LiveNotificationItem {
  id: string
  group: 'Orders' | 'Expiration Alerts' | 'Donations' | 'Reviews'
  title: string
  subtitle: string
  to: string
}

async function fetchRoleNotifications(params: {
  userId: string
  role: string
  shopId?: string
  warningDays?: number
  foodBankId?: string
}): Promise<LiveNotificationItem[]> {
  const client = supabase
  if (!client) return []

  const items: LiveNotificationItem[] = []

  if (params.role === 'customer') {
    const { data: orders } = await client
      .from('discount_orders')
      .select('id, order_code, pickup_by, status')
      .eq('customer_id', params.userId)
      .in('status', ['reserved', 'picked_up'])
      .order('created_at', { ascending: false })
      .limit(5)

    for (const o of orders ?? []) {
      if (o.status === 'reserved') {
        items.push({
          id: `ord-${o.id}`,
          group: 'Orders',
          title: `Pickup ready: ${o.order_code}`,
          subtitle: `Collect before ${new Date(o.pickup_by).toLocaleString('en-BD', {
            dateStyle: 'short',
            timeStyle: 'short',
          })}`,
          to: '/orders',
        })
      } else if (o.status === 'picked_up') {
        items.push({
          id: `rev-${o.id}`,
          group: 'Reviews',
          title: `Order ${o.order_code} completed`,
          subtitle: 'Leave a rating for this store or product',
          to: '/orders?tab=completed',
        })
      }
    }
  } else if (params.role === 'shopkeeper' && params.shopId) {
    const cutoff = addDaysToIso(getLocalTodayIso(), params.warningDays ?? 5)
    const [batchesRes, ordersRes, claimsRes] = await Promise.all([
      client
        .from('inventory_batches')
        .select('id, batch_code, expiry_date, physical_quantity, reserved_quantity')
        .eq('shop_id', params.shopId)
        .eq('status', 'active')
        .lte('expiry_date', cutoff)
        .order('expiry_date', { ascending: true })
        .limit(5),
      client
        .from('discount_orders')
        .select('id, order_code, quantity')
        .eq('shop_id', params.shopId)
        .eq('status', 'reserved')
        .order('created_at', { ascending: false })
        .limit(5),
      client
        .from('donation_claims')
        .select('id, claim_code, quantity')
        .eq('shop_id', params.shopId)
        .eq('status', 'pending_approval')
        .order('created_at', { ascending: false })
        .limit(5),
    ])

    for (const b of batchesRes.data ?? []) {
      if (Number(b.physical_quantity) - Number(b.reserved_quantity) > 0) {
        items.push({
          id: `exp-${b.id}`,
          group: 'Expiration Alerts',
          title: `Batch ${b.batch_code} expiring soon`,
          subtitle: `Expires ${b.expiry_date} — create discount or donation`,
          to: '/shop?tab=expiring',
        })
      }
    }
    for (const o of ordersRes.data ?? []) {
      items.push({
        id: `sord-${o.id}`,
        group: 'Orders',
        title: `Pending pickup: ${o.order_code}`,
        subtitle: `Customer reservation waiting (${Number(o.quantity)} units)`,
        to: '/shop?tab=orders',
      })
    }
    for (const c of claimsRes.data ?? []) {
      items.push({
        id: `sdon-${c.id}`,
        group: 'Donations',
        title: `Donation claim ${c.claim_code}`,
        subtitle: 'Waiting for your shop approval',
        to: '/shop?tab=donations',
      })
    }
  } else if (params.role === 'food_bank' && params.foodBankId) {
    const [claimsRes, offersRes] = await Promise.all([
      client
        .from('donation_claims')
        .select('id, claim_code, status')
        .eq('food_bank_id', params.foodBankId)
        .in('status', ['approved_reserved', 'pending_approval'])
        .order('created_at', { ascending: false })
        .limit(5),
      client
        .from('donation_offers')
        .select('id, collection_deadline')
        .eq('status', 'open')
        .order('collection_deadline', { ascending: true })
        .limit(3),
    ])

    for (const c of claimsRes.data ?? []) {
      items.push({
        id: `fc-${c.id}`,
        group: 'Donations',
        title:
          c.status === 'approved_reserved'
            ? `Approved pickup: ${c.claim_code}`
            : `Claim pending: ${c.claim_code}`,
        subtitle:
          c.status === 'approved_reserved'
            ? 'Ready for collection at the donor store'
            : 'Awaiting store confirmation',
        to: '/orders',
      })
    }
    if ((offersRes.data ?? []).length > 0) {
      items.push({
        id: 'open-surplus',
        group: 'Donations',
        title: `${offersRes.data?.length} active surplus donation offer(s)`,
        subtitle: 'Browse available FREE community donations',
        to: '/redistribution',
      })
    }
  } else if (params.role === 'admin') {
    const { data: pendingBanks } = await client
      .from('food_banks')
      .select('id, organization_name')
      .eq('verification_status', 'pending')
      .limit(5)

    for (const fb of pendingBanks ?? []) {
      items.push({
        id: `adm-${fb.id}`,
        group: 'Donations',
        title: `Verify organization: ${fb.organization_name}`,
        subtitle: 'Pending admin verification',
        to: '/admin',
      })
    }
  }

  return items
}

const GROUP_ICONS: Record<LiveNotificationItem['group'], typeof Bell> = {
  Orders: ShoppingBag,
  'Expiration Alerts': AlertTriangle,
  Donations: HeartHandshake,
  Reviews: Star,
}

/**
 * Compact notification bell with dropdown/drawer grouped by Orders, Expiration Alerts, Donations, and Reviews.
 */
export function NotificationDrawer() {
  const { user, profile, shopMembership, foodBank } = useAuth()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<LiveNotificationItem[]>([])

  useEffect(() => {
    if (!user || !profile || !supabase) return
    let active = true
    void fetchRoleNotifications({
      userId: user.id,
      role: profile.role,
      shopId: shopMembership?.shop.id,
      warningDays: shopMembership?.shop.warning_threshold_days,
      foodBankId: foodBank?.id,
    }).then((rows) => {
      if (active) setItems(rows)
    })
    return () => {
      active = false
    }
  }, [foodBank?.id, profile, shopMembership?.shop.id, shopMembership?.shop.warning_threshold_days, user])

  if (!user || !profile) return null

  const groups = (['Orders', 'Expiration Alerts', 'Donations', 'Reviews'] as const).filter(
    (g) => items.some((i) => i.group === g),
  )

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        aria-expanded={open}
        className="relative flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white text-[#1C2434] hover:bg-[#F8F9FC]"
      >
        <Bell className="h-[18px] w-[18px]" />
        {items.length > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E85040] px-1 text-[10px] font-bold text-white">
            {items.length > 9 ? '9+' : items.length}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-xl sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-96">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
              <div>
                <h2 className="text-sm font-bold text-[#1C2434]">Notifications</h2>
                <p className="text-xs text-[#687181]">Live updates for your account</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="rounded-lg p-1 text-[#687181] hover:bg-[#F8F9FC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {items.length === 0 ? (
              <div className="py-8 text-center">
                <Bell className="mx-auto h-6 w-6 text-[#687181]" />
                <p className="mt-2 text-sm font-medium text-[#1C2434]">All caught up</p>
                <p className="mt-0.5 text-xs text-[#687181]">No pending alerts right now.</p>
              </div>
            ) : (
              <div className="mt-3 max-h-[60vh] space-y-4 overflow-y-auto pr-1">
                {groups.map((group) => {
                  const GroupIcon = GROUP_ICONS[group]
                  const groupRows = items.filter((i) => i.group === group)
                  return (
                    <div key={group} className="space-y-1.5">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#687181] uppercase">
                        <GroupIcon className="h-3.5 w-3.5 text-[#E85040]" />
                        {group}
                      </p>
                      {groupRows.map((item) => (
                        <Link
                          key={item.id}
                          to={item.to}
                          onClick={() => setOpen(false)}
                          className="block rounded-xl border border-[#E5E7EB] bg-[#F8F9FC]/60 p-3 hover:border-[#E85040]/40 hover:bg-[#FDECE7]/30"
                        >
                          <p className="text-xs font-semibold text-[#1C2434]">{item.title}</p>
                          <p className="mt-0.5 text-xs text-[#687181]">{item.subtitle}</p>
                        </Link>
                      ))}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
