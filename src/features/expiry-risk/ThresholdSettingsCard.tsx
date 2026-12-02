import { CheckCircle2, Clock, Loader2, Save } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import type { Shop } from '../../types/database'

interface ThresholdSettingsCardProps {
  shop: Shop
  onSaved: () => Promise<void>
}

/**
 * Shared configurable expiry reminder thresholds card backed by public.shops.
 */
export function ThresholdSettingsCard({ shop, onSaved }: ThresholdSettingsCardProps) {
  const [criticalDays, setCriticalDays] = useState(shop.critical_threshold_days)
  const [warningDays, setWarningDays] = useState(shop.warning_threshold_days)
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const handleUpdateThresholds = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return

    setSaveMessage(null)
    setSaveError(null)

    if (warningDays < criticalDays) {
      setSaveError('Warning threshold must be greater than or equal to critical threshold.')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase
        .from('shops')
        .update({
          critical_threshold_days: criticalDays,
          warning_threshold_days: warningDays,
        })
        .eq('id', shop.id)

      if (error) {
        setSaveError(error.message)
      } else {
        setSaveMessage('Alert thresholds updated in PostgreSQL.')
        await onSaved()
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={handleUpdateThresholds}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">Configurable Alert Thresholds</h3>
          </div>
          <p className="max-w-xl text-xs text-slate-500">
            Threshold alerts are inventory management reminders, not food-safety guarantees.
            Physical inspection is always required, and expired items are strictly blocked from
            discounting or donation.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="radarCriticalDays" className="block text-xs font-medium text-slate-700">
              Critical (days)
            </label>
            <input
              id="radarCriticalDays"
              type="number"
              min={0}
              max={30}
              value={criticalDays}
              onChange={(e) => setCriticalDays(Number(e.target.value))}
              className="mt-1 w-24 rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="radarWarningDays" className="block text-xs font-medium text-slate-700">
              Warning (days)
            </label>
            <input
              id="radarWarningDays"
              type="number"
              min={0}
              max={60}
              value={warningDays}
              onChange={(e) => setWarningDays(Number(e.target.value))}
              className="mt-1 w-24 rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Thresholds
          </button>
        </div>
      </div>

      {saveError && <p className="mt-2.5 text-xs text-rose-700">{saveError}</p>}
      {saveMessage && (
        <p className="mt-2.5 flex items-center gap-1.5 text-xs text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {saveMessage}
        </p>
      )}
    </form>
  )
}
