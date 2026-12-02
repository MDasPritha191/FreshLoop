import { HeartHandshake, Loader2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'

/**
 * Registration form for Food Bank organizations.
 * Newly submitted food banks always start in 'pending' verification status.
 */
export function FoodBankOnboarding() {
  const { user, profile, refreshAccountData } = useAuth()
  const [organizationName, setOrganizationName] = useState('')
  const [registrationNumber, setRegistrationNumber] = useState('')
  const [contactPerson, setContactPerson] = useState(profile?.full_name ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [area, setArea] = useState(profile?.area ?? '')
  const [address, setAddress] = useState('')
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

      await refreshAccountData()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <HeartHandshake className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Register Your Food Bank</h1>
          <p className="text-sm text-slate-600">
            Applications stay in <strong>pending</strong> status until manually verified by an admin.
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="orgName" className="block text-sm font-medium text-slate-700">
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
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="regNum" className="block text-sm font-medium text-slate-700">
              Registration / NGO ID (Optional)
            </label>
            <input
              id="regNum"
              type="text"
              value={registrationNumber}
              onChange={(e) => setRegistrationNumber(e.target.value)}
              placeholder="e.g., NGOAB-1234"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="contactPerson" className="block text-sm font-medium text-slate-700">
              Contact Person
            </label>
            <input
              id="contactPerson"
              type="text"
              required
              minLength={2}
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="fbPhone" className="block text-sm font-medium text-slate-700">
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
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="fbArea" className="block text-sm font-medium text-slate-700">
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
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="fbAddress" className="block text-sm font-medium text-slate-700">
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
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Submit Application for Admin Verification
        </button>
      </form>
    </div>
  )
}
