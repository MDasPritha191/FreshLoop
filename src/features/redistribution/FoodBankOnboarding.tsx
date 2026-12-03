import { HeartHandshake, Loader2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'

function readPendingOrg(email?: string | null) {
  if (!email) return null
  try {
    const raw = window.localStorage.getItem(`freshloop_pending_setup_${email.toLowerCase()}`)
    return raw ? (JSON.parse(raw) as Record<string, string>) : null
  } catch {
    return null
  }
}

/**
 * Registration form for Food Bank / Organization accounts.
 * Newly submitted organizations start in 'pending' verification status.
 */
export function FoodBankOnboarding() {
  const { user, profile, refreshAccountData } = useAuth()
  const pending = readPendingOrg(user?.email)

  const [organizationName, setOrganizationName] = useState(pending?.organizationName ?? '')
  const [registrationNumber, setRegistrationNumber] = useState(pending?.registrationNumber ?? '')
  const [contactPerson, setContactPerson] = useState(pending?.fullName ?? profile?.full_name ?? '')
  const [phone, setPhone] = useState(pending?.phone ?? profile?.phone ?? '')
  const [area, setArea] = useState(pending?.area ?? profile?.area ?? '')
  const [address, setAddress] = useState(pending?.address ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user) return

    setError(null)
    setSubmitting(true)
    try {
      const { error: insertError } = await supabase.from('food_banks').insert({
        user_id: user.id,
        organization_name: organizationName.trim(),
        registration_number: registrationNumber.trim() || null,
        contact_person: contactPerson.trim(),
        phone: phone.trim(),
        area: area.trim(),
        address: address.trim(),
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
          <HeartHandshake className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-xl font-bold text-[#1C2434]">Register Your Organization</h1>
          <p className="text-sm text-[#687181]">
            Applications stay in <strong>pending</strong> status until manually verified by an admin.
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="orgName" className="block text-sm font-medium text-[#1C2434]">
            Organization Name
          </label>
          <input
            id="orgName"
            type="text"
            required
            minLength={2}
            value={organizationName}
            onChange={(e) => setOrganizationName(e.target.value)}
            placeholder="e.g., Bidyanondo Community Kitchen"
            className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="regNum" className="block text-sm font-medium text-[#1C2434]">
              Registration / NGO ID (Optional)
            </label>
            <input
              id="regNum"
              type="text"
              value={registrationNumber}
              onChange={(e) => setRegistrationNumber(e.target.value)}
              placeholder="e.g., NGOAB-1234"
              className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="contactPerson" className="block text-sm font-medium text-[#1C2434]">
              Representative Name
            </label>
            <input
              id="contactPerson"
              type="text"
              required
              minLength={2}
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="fbPhone" className="block text-sm font-medium text-[#1C2434]">
              Phone
            </label>
            <input
              id="fbPhone"
              type="tel"
              required
              minLength={6}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="fbArea" className="block text-sm font-medium text-[#1C2434]">
              Service Area
            </label>
            <input
              id="fbArea"
              type="text"
              required
              minLength={2}
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="e.g., Mohammadpur, Dhaka"
              className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="fbAddress" className="block text-sm font-medium text-[#1C2434]">
            Office / Distribution Center Address
          </label>
          <input
            id="fbAddress"
            type="text"
            required
            minLength={4}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="House, Road, District"
            className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:border-[#E85040] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Submit Application for Verification
        </button>
      </form>
    </div>
  )
}
