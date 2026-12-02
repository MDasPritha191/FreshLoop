import { Loader2, Store } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'

/**
 * Allows a newly registered shopkeeper to create their shop record.
 * Database trigger auto_add_shop_owner() assigns them as 'owner' in shop_members.
 */
export function ShopOnboarding() {
  const { user, refreshAccountData } = useAuth()
  const [name, setName] = useState('')
  const [area, setArea] = useState('')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [criticalDays, setCriticalDays] = useState(2)
  const [warningDays, setWarningDays] = useState(5)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleCreateShop = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user) return

    setError(null)
    if (warningDays < criticalDays) {
      setError('Warning threshold days must be greater than or equal to critical threshold days.')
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

      await refreshAccountData()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <Store className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Set Up Your Grocery Shop</h1>
          <p className="text-sm text-slate-600">
            Inventory belongs to your shop so staff can collaborate safely in future updates.
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <form onSubmit={handleCreateShop} className="mt-6 space-y-4">
        <div>
          <label htmlFor="shopName" className="block text-sm font-medium text-slate-700">
            Shop Name
          </label>
          <input
            id="shopName"
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Mayer Doa Departmental Store"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="shopArea" className="block text-sm font-medium text-slate-700">
              Area / Thana
            </label>
            <input
              id="shopArea"
              type="text"
              required
              minLength={2}
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g., Mirpur-10, Dhaka"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="shopPhone" className="block text-sm font-medium text-slate-700">
              Shop Phone
            </label>
            <input
              id="shopPhone"
              type="tel"
              required
              minLength={6}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="shopAddress" className="block text-sm font-medium text-slate-700">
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
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-semibold text-slate-800">
            Initial Expiry Reminder Thresholds (Configurable)
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Operational inventory reminders only — not food-safety guarantees. Expired batches are
            always blocked from sale or donation.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="criticalDays" className="block text-xs font-medium text-slate-700">
                Critical Alert (days before expiry)
              </label>
              <input
                id="criticalDays"
                type="number"
                min={0}
                max={30}
                value={criticalDays}
                onChange={(e) => setCriticalDays(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="warningDays" className="block text-xs font-medium text-slate-700">
                Warning Alert (days before expiry)
              </label>
              <input
                id="warningDays"
                type="number"
                min={0}
                max={60}
                value={warningDays}
                onChange={(e) => setWarningDays(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Register Shop &amp; Continue
        </button>
      </form>
    </div>
  )
}
