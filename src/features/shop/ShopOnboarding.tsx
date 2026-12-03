import { Loader2, Store } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'

function readPendingSetup(email?: string | null) {
  if (!email) return null
  try {
    const raw = window.localStorage.getItem(`freshloop_pending_setup_${email.toLowerCase()}`)
    return raw ? (JSON.parse(raw) as Record<string, string>) : null
  } catch {
    return null
  }
}

/**
 * Allows a newly registered seller to finish creating their store record.
 */
export function ShopOnboarding() {
  const { user, profile, refreshAccountData } = useAuth()
  const pending = readPendingSetup(user?.email)

  const [name, setName] = useState(pending?.storeName ?? '')
  const [area, setArea] = useState(pending?.area ?? profile?.area ?? '')
  const [address, setAddress] = useState(pending?.address ?? '')
  const [phone, setPhone] = useState(pending?.phone ?? profile?.phone ?? '')
  const [criticalDays, setCriticalDays] = useState(2)
  const [warningDays, setWarningDays] = useState(5)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleCreateShop = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user) return

    setError(null)
    if (warningDays < criticalDays) {
      setError('Warning alert days must be greater than or equal to critical alert days.')
      return
    }

    setSubmitting(true)
    try {
      const { error: insertError } = await supabase.from('shops').insert({
        name: name.trim(),
        area: area.trim(),
        address: address.trim(),
        phone: phone.trim(),
        critical_threshold_days: criticalDays,
        warning_threshold_days: warningDays,
        created_by: user.id,
      })

      if (insertError) {
        setError(insertError.message)
        return
      }

      if (user.email) {
        window.localStorage.removeItem(`freshloop_pending_setup_${user.email.toLowerCase()}`)
      }
      await refreshAccountData()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xs sm:p-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FDECE7] text-[#E85040]">
          <Store className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-xl font-bold text-[#1C2434]">Set Up Your Store</h1>
          <p className="text-sm text-[#687181]">
            Complete your store profile to start managing stock and listings.
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      <form onSubmit={handleCreateShop} className="mt-6 space-y-4">
        <div>
          <label htmlFor="shopName" className="block text-sm font-medium text-[#1C2434]">
            Store Name
          </label>
          <input
            id="shopName"
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Mayer Doa Departmental Store"
            className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="shopArea" className="block text-sm font-medium text-[#1C2434]">
              Area / Neighborhood
            </label>
            <input
              id="shopArea"
              type="text"
              required
              minLength={2}
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g., Mirpur-10, Dhaka"
              className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="shopPhone" className="block text-sm font-medium text-[#1C2434]">
              Store Phone
            </label>
            <input
              id="shopPhone"
              type="tel"
              required
              minLength={6}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="shopAddress" className="block text-sm font-medium text-[#1C2434]">
            Full Street Address
          </label>
          <input
            id="shopAddress"
            type="text"
            required
            minLength={4}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="House, Road, Block"
            className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
          />
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-4">
          <p className="text-xs font-semibold text-[#1C2434]">
            Expiration Alert Thresholds
          </p>
          <p className="mt-0.5 text-xs text-[#687181]">
            Configure how early you want expiration alerts before a batch expires.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="criticalDays" className="block text-xs font-medium text-[#1C2434]">
                Critical Alert (days before expiry)
              </label>
              <input
                id="criticalDays"
                type="number"
                min={0}
                max={30}
                value={criticalDays}
                onChange={(e) => setCriticalDays(Number(e.target.value))}
                className="mt-1 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-2 text-sm focus:border-[#E85040] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="warningDays" className="block text-xs font-medium text-[#1C2434]">
                Warning Alert (days before expiry)
              </label>
              <input
                id="warningDays"
                type="number"
                min={0}
                max={60}
                value={warningDays}
                onChange={(e) => setWarningDays(Number(e.target.value))}
                className="mt-1 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-2 text-sm focus:border-[#E85040] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Save Store &amp; Continue
        </button>
      </form>
    </div>
  )
}
