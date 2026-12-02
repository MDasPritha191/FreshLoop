import {
  AlertOctagon,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  Lock,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'
import type {
  BatchRiskAction,
  Category,
  InventoryBatch,
  Product,
  SalesTransaction,
  Shop,
} from '../../types/database'
import { formatBdt, formatProductSpec } from '../halkhata/halkhataUtils'
import { ExpiryRiskSummaryStrip } from './ExpiryRiskSummaryStrip'
import { ThresholdSettingsCard } from './ThresholdSettingsCard'
import {
  assessBatchesRisk,
  type BatchRiskAssessment,
  type PredictedRiskLevel,
} from './riskPredictionEngine'

interface ExpiryRiskRadarPanelProps {
  shop: Shop
  categories: Category[]
  products: Product[]
  batches: InventoryBatch[]
  sales: SalesTransaction[]
  riskActions: BatchRiskAction[]
  onDataChanged: () => Promise<void>
  onShopUpdated: () => Promise<void>
  onOpenDealsTab: () => void
  onOpenDonationsTab: () => void
}

type RiskFilter = 'all_at_risk' | 'critical' | 'watch' | 'expired' | 'all'

const LEVEL_STYLES: Record<PredictedRiskLevel, string> = {
  Expired: 'border-rose-300 bg-rose-50 text-rose-800',
  'Critical Risk': 'border-orange-300 bg-orange-50 text-orange-800',
  'High Risk': 'border-amber-300 bg-amber-50 text-amber-900',
  Watch: 'border-yellow-300 bg-yellow-50 text-yellow-900',
  'Low Risk': 'border-emerald-200 bg-emerald-50 text-emerald-800',
}

interface PendingActionDraft {
  batchId: string
  mode: 'markdown' | 'donation' | 'discard'
  quantity: string
  discountPct: string
  notes: string
}

/**
 * Expiry & AI Risk Radar workspace:
 * - Deterministic sell-through velocity risk predictions
 * - Hard safety lock on expired batches (write-off only)
 * - Queue valid at-risk batches for Smart Discount or Food Bank Donation
 */
export function ExpiryRiskRadarPanel({
  shop,
  categories,
  products,
  batches,
  sales,
  riskActions,
  onDataChanged,
  onShopUpdated,
  onOpenDealsTab,
  onOpenDonationsTab,
}: ExpiryRiskRadarPanelProps) {
  const { user } = useAuth()
  const [filter, setFilter] = useState<RiskFilter>('all_at_risk')
  const [draft, setDraft] = useState<PendingActionDraft | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const assessments = assessBatchesRisk({
    batches,
    products,
    categories,
    sales,
    criticalThresholdDays: shop.critical_threshold_days,
    warningThresholdDays: shop.warning_threshold_days,
  })

  const productMap = new Map(products.map((p) => [p.id, p]))
  const batchMap = new Map(batches.map((b) => [b.id, b]))

  const filterCounts = {
    all_at_risk: assessments.filter((a) => a.riskLevel !== 'Low Risk').length,
    critical: assessments.filter(
      (a) => a.riskLevel === 'Critical Risk' || a.riskLevel === 'High Risk',
    ).length,
    watch: assessments.filter((a) => a.riskLevel === 'Watch').length,
    expired: assessments.filter((a) => a.riskLevel === 'Expired').length,
    all: assessments.length,
  }

  const visibleAssessments = assessments.filter((a) => {
    switch (filter) {
      case 'all_at_risk':
        return a.riskLevel !== 'Low Risk'
      case 'critical':
        return a.riskLevel === 'Critical Risk' || a.riskLevel === 'High Risk'
      case 'watch':
        return a.riskLevel === 'Watch'
      case 'expired':
        return a.riskLevel === 'Expired'
      case 'all':
      default:
        return true
    }
  })

  const openActionDraft = (
    item: BatchRiskAssessment,
    mode: 'markdown' | 'donation' | 'discard',
  ) => {
    setActionError(null)
    setActionSuccess(null)
    const defaultQty =
      item.projectedUnsoldSurplus > 0
        ? Math.min(item.projectedUnsoldSurplus, Number(item.batch.available_quantity))
        : Number(item.batch.available_quantity)

    setDraft({
      batchId: item.batch.id,
      mode,
      quantity: String(defaultQty),
      discountPct: String(item.recommendedDiscountPct ?? 30),
      notes: '',
    })
  }

  const handleConfirmAction = async (e: FormEvent, item: BatchRiskAssessment) => {
    e.preventDefault()
    if (!supabase || !user || !draft) return

    setActionError(null)
    setActionSuccess(null)
    setSubmitting(true)

    try {
      if (draft.mode === 'discard') {
        const { error } = await supabase.rpc('discard_expired_batch', {
          p_shop_id: shop.id,
          p_batch_id: item.batch.id,
          p_notes: draft.notes.trim() || null,
        })
        if (error) {
          setActionError(error.message)
          return
        }
        setActionSuccess(
          `Logged expired write-off for ${item.product.name} (${item.batch.batch_code}).`,
        )
      } else {
        const qtyNum = Number(draft.quantity)
        if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
          setActionError('Quantity flagged must be greater than 0.')
          return
        }
        if (qtyNum > Number(item.batch.available_quantity)) {
          setActionError(
            `Cannot flag more than available stock (${item.batch.available_quantity} ${item.product.unit}).`,
          )
          return
        }

        const isMarkdown = draft.mode === 'markdown'
        const discountPctNum = isMarkdown ? Number(draft.discountPct) : null
        if (
          isMarkdown &&
          (discountPctNum === null ||
            !Number.isFinite(discountPctNum) ||
            discountPctNum <= 0 ||
            discountPctNum > 95)
        ) {
          setActionError('Discount percentage must be between 1% and 95%.')
          return
        }

        const suggestedPrice =
          isMarkdown && discountPctNum !== null
            ? Number((Number(item.batch.selling_price_per_unit) * (1 - discountPctNum / 100)).toFixed(2))
            : null

        const actionType = isMarkdown ? 'markdown_queued' : 'donation_queued'
        const existingQueued = riskActions.find(
          (a) =>
            a.batch_id === item.batch.id &&
            a.action_type === actionType &&
            a.status === 'queued',
        )

        const { error } = existingQueued
          ? await supabase
              .from('batch_risk_actions')
              .update({
                recommended_discount_pct: discountPctNum,
                suggested_price: suggestedPrice,
                quantity_flagged: qtyNum,
                notes: draft.notes.trim() || null,
              })
              .eq('id', existingQueued.id)
          : await supabase.from('batch_risk_actions').insert({
              shop_id: shop.id,
              batch_id: item.batch.id,
              product_id: item.product.id,
              action_type: actionType,
              recommended_discount_pct: discountPctNum,
              suggested_price: suggestedPrice,
              quantity_flagged: qtyNum,
              status: 'queued',
              notes: draft.notes.trim() || null,
              created_by: user.id,
            })

        if (error) {
          setActionError(error.message)
          return
        }

        setActionSuccess(
          isMarkdown
            ? `Queued ${qtyNum} ${item.product.unit} of ${item.product.name} for Smart Discount (${discountPctNum}% off · ${formatBdt(suggestedPrice ?? 0)}).`
            : `Queued ${qtyNum} ${item.product.unit} of ${item.product.name} for Food Bank Donation.`,
        )
      }

      setDraft(null)
      await onDataChanged()
    } finally {
      setSubmitting(false)
    }
  }

  const filterButtons: { key: RiskFilter; label: string }[] = [
    { key: 'all_at_risk', label: `All At-Risk (${filterCounts.all_at_risk})` },
    { key: 'critical', label: `Critical / High (${filterCounts.critical})` },
    { key: 'watch', label: `Warning / Watch (${filterCounts.watch})` },
    { key: 'expired', label: `Expired (${filterCounts.expired})` },
    { key: 'all', label: `All Active Stock (${filterCounts.all})` },
  ]

  return (
    <div className="space-y-6">
      <ExpiryRiskSummaryStrip assessments={assessments} />

      <ThresholdSettingsCard
        key={`${shop.id}-${shop.critical_threshold_days}-${shop.warning_threshold_days}`}
        shop={shop}
        onSaved={onShopUpdated}
      />

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span>{actionSuccess}</span>
          </span>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onOpenDealsTab}
              className="text-xs font-bold text-emerald-800 underline hover:text-emerald-950"
            >
              Discount Deals →
            </button>
            <button
              type="button"
              onClick={onOpenDonationsTab}
              className="text-xs font-bold text-emerald-800 underline hover:text-emerald-950"
            >
              Food Bank Donations →
            </button>
          </div>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {filterButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => setFilter(btn.key)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                filter === btn.key
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Prioritized Risk Queue */}
      {visibleAssessments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="font-semibold text-slate-900">No batches in this risk category</p>
          <p className="mt-1 text-sm text-slate-500">
            {assessments.length === 0
              ? 'Add products and batches in Stock & Batches to activate AI sell-through risk monitoring.'
              : 'All batches in this filter look clear. Try switching to "All Active Stock" to inspect every batch.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleAssessments.map((item) => {
            const batchQueuedActions = riskActions.filter(
              (act) => act.batch_id === item.batch.id && act.status === 'queued',
            )
            const isEditingThis = draft?.batchId === item.batch.id
            const draftPricePreview =
              draft && draft.mode === 'markdown'
                ? Number(
                    (
                      Number(item.batch.selling_price_per_unit) *
                      (1 - (Number(draft.discountPct) || 0) / 100)
                    ).toFixed(2),
                  )
                : null

            return (
              <div
                key={item.batch.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{item.product.name}</h3>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {formatProductSpec(item.product)}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                        {item.batch.batch_code}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          LEVEL_STYLES[item.riskLevel]
                        }`}
                      >
                        {item.riskLevel} · Score {item.riskScore}/100
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs text-slate-600">
                      Available:{' '}
                      <strong>
                        {Number(item.batch.available_quantity)} {item.product.unit}
                      </strong>{' '}
                      · Reserved: {Number(item.batch.reserved_quantity)} {item.product.unit} ·
                      Expiry: <strong>{item.batch.expiry_date}</strong> (
                      {item.isExpired
                        ? `${Math.abs(item.daysRemaining)}d overdue`
                        : item.daysRemaining === 0
                          ? 'Expires today'
                          : `${item.daysRemaining}d left`}
                      )
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <span className="text-[11px] font-medium text-slate-500">Value at Risk</span>
                    <p className="text-lg font-bold text-slate-900">{formatBdt(item.valueAtRisk)}</p>
                  </div>
                </div>

                {/* Velocity & AI Sell-Through Prediction Box */}
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                      <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                      Sell-Through Risk Insight
                    </span>
                    {item.isEstimatedVelocity && !item.isExpired && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        New item — estimated velocity
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-slate-700">{item.explanation}</p>

                  {!item.isExpired && (
                    <div className="mt-2.5 grid gap-2 border-t border-slate-200 pt-2.5 sm:grid-cols-4">
                      <div>
                        <span className="text-slate-500">Daily Velocity</span>
                        <p className="font-semibold text-slate-900">
                          {item.dailyVelocity} {item.product.unit}/day
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Projected Sold</span>
                        <p className="font-semibold text-slate-900">
                          {item.projectedUnitsSold} {item.product.unit}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Projected Unsold</span>
                        <p className="font-semibold text-amber-800">
                          {item.projectedUnsoldSurplus} {item.product.unit}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Suggested Markdown</span>
                        <p className="font-semibold text-emerald-700">
                          {item.recommendedDiscountPct}% off ({formatBdt(item.suggestedPrice ?? 0)}
                          /{item.product.unit})
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Existing Queued Actions Badges */}
                {batchQueuedActions.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {batchQueuedActions.map((act) => (
                      <span
                        key={act.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {act.action_type === 'markdown_queued'
                          ? `Queued for ${act.recommended_discount_pct}% Discount (${formatBdt(
                              Number(act.suggested_price ?? 0),
                            )}) · ${Number(act.quantity_flagged)} ${item.product.unit}`
                          : `Queued for Donation · ${Number(act.quantity_flagged)} ${
                              item.product.unit
                            }`}
                      </span>
                    ))}
                  </div>
                )}

                {/* Action Buttons */}
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  {item.isExpired ? (
                    <>
                      <button
                        type="button"
                        disabled
                        title="Expired items are permanently locked from sale or donation"
                        className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-400"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Discount Locked (Expired)
                      </button>
                      <button
                        type="button"
                        disabled
                        title="Expired items are permanently locked from sale or donation"
                        className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-400"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Donation Locked (Expired)
                      </button>
                      <button
                        type="button"
                        onClick={() => openActionDraft(item, 'discard')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Log Expired Write-Off
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={Number(item.batch.available_quantity) <= 0}
                        onClick={() => openActionDraft(item, 'markdown')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Tag className="h-3.5 w-3.5" />
                        {batchQueuedActions.some((a) => a.action_type === 'markdown_queued')
                          ? 'Update Queued Discount'
                          : `Queue for Smart Discount (${item.recommendedDiscountPct}% off · ${formatBdt(
                              item.suggestedPrice ?? 0,
                            )})`}
                      </button>
                      <button
                        type="button"
                        disabled={Number(item.batch.available_quantity) <= 0}
                        onClick={() => openActionDraft(item, 'donation')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                      >
                        <HeartHandshake className="h-3.5 w-3.5" />
                        {batchQueuedActions.some((a) => a.action_type === 'donation_queued')
                          ? 'Update Queued Donation'
                          : 'Queue for Food Bank Donation'}
                      </button>
                    </>
                  )}
                </div>

                {/* Inline Confirm Form for Queueing or Write-Off */}
                {isEditingThis && draft && (
                  <form
                    onSubmit={(e) => void handleConfirmAction(e, item)}
                    className="mt-4 space-y-3 rounded-xl border border-emerald-300 bg-slate-50 p-4 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">
                        {draft.mode === 'discard'
                          ? `Confirm Expired Write-Off (${item.batch.batch_code})`
                          : draft.mode === 'markdown'
                            ? `Queue Smart Discount (${item.batch.batch_code})`
                            : `Queue Food Bank Donation (${item.batch.batch_code})`}
                      </span>
                    </div>

                    {draft.mode === 'discard' ? (
                      <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-rose-900">
                        <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          This will write off{' '}
                          <strong>
                            {Number(item.batch.physical_quantity)} {item.product.unit}
                          </strong>{' '}
                          and mark batch <strong>{item.batch.batch_code}</strong> as expired with 0
                          remaining stock.
                        </span>
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block font-medium text-slate-700">
                            Quantity to Queue ({item.product.unit}, max{' '}
                            {Number(item.batch.available_quantity)})
                          </label>
                          <input
                            type="number"
                            required
                            min="0.001"
                            max={Number(item.batch.available_quantity)}
                            step="0.001"
                            value={draft.quantity}
                            onChange={(e) =>
                              setDraft((prev) => (prev ? { ...prev, quantity: e.target.value } : prev))
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                        </div>

                        {draft.mode === 'markdown' && (
                          <>
                            <div>
                              <label className="block font-medium text-slate-700">
                                Discount (%)
                              </label>
                              <input
                                type="number"
                                required
                                min={1}
                                max={95}
                                step="1"
                                value={draft.discountPct}
                                onChange={(e) =>
                                  setDraft((prev) =>
                                    prev ? { ...prev, discountPct: e.target.value } : prev,
                                  )
                                }
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                              />
                            </div>
                            <div>
                              <span className="block font-medium text-slate-700">
                                Suggested Price
                              </span>
                              <p className="mt-2 text-sm font-bold text-emerald-700">
                                {formatBdt(draftPricePreview ?? 0)} / {item.product.unit}
                              </p>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="block font-medium text-slate-700">Notes (Optional)</label>
                      <input
                        type="text"
                        value={draft.notes}
                        onChange={(e) =>
                          setDraft((prev) => (prev ? { ...prev, notes: e.target.value } : prev))
                        }
                        placeholder={
                          draft.mode === 'discard'
                            ? 'e.g., Spoiled on inspection, discarded'
                            : 'e.g., Front-shelf promo or pickup window note'
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={submitting}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                          draft.mode === 'discard'
                            ? 'bg-rose-600 hover:bg-rose-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraft(null)}
                        className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Recent Risk Actions Audit Log */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-base font-semibold text-slate-900">
          Risk Action Queue &amp; Write-Off Log ({riskActions.length})
        </h3>
        {riskActions.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No risk actions queued yet. Flag an at-risk batch above for Smart Discount, Food Bank
            Donation, or Expired Write-Off.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {riskActions.slice(0, 20).map((act) => {
              const prod = productMap.get(act.product_id)
              const batch = batchMap.get(act.batch_id)
              return (
                <div
                  key={act.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {prod?.name ?? 'Product'}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
                        {batch?.batch_code ?? 'Batch'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          act.action_type === 'discarded_expired'
                            ? 'bg-rose-100 text-rose-800'
                            : act.action_type === 'markdown_queued'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {act.action_type === 'markdown_queued'
                          ? 'Discount Queued'
                          : act.action_type === 'donation_queued'
                            ? 'Donation Queued'
                            : 'Expired Write-Off'}
                      </span>
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-700 capitalize">
                        {act.status}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600">
                      Qty:{' '}
                      <strong>
                        {Number(act.quantity_flagged)} {prod?.unit ?? 'units'}
                      </strong>
                      {act.action_type === 'markdown_queued' && act.suggested_price !== null
                        ? ` · ${act.recommended_discount_pct}% off -> ${formatBdt(
                            Number(act.suggested_price),
                          )}`
                        : ''}
                      {act.notes ? ` · ${act.notes}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {new Date(act.created_at).toLocaleString('en-BD', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
