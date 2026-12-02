import { AlertOctagon, AlertTriangle, Banknote, Boxes } from 'lucide-react'
import { formatBdt } from '../halkhata/halkhataUtils'
import type { BatchRiskAssessment } from './riskPredictionEngine'

interface ExpiryRiskSummaryStripProps {
  assessments: BatchRiskAssessment[]
}

/**
 * Displays top-level risk metrics: Total Value at Risk, Critical/High count, Expired count, Units at Risk.
 */
export function ExpiryRiskSummaryStrip({ assessments }: ExpiryRiskSummaryStripProps) {
  const totalValueAtRisk = assessments.reduce((sum, a) => sum + a.valueAtRisk, 0)

  const criticalOrHighCount = assessments.filter(
    (a) => a.riskLevel === 'Critical Risk' || a.riskLevel === 'High Risk',
  ).length

  const expiredCount = assessments.filter((a) => a.riskLevel === 'Expired').length

  const totalUnitsAtRisk = Number(
    assessments
      .filter((a) => a.riskLevel !== 'Low Risk')
      .reduce((sum, a) => sum + a.projectedUnsoldSurplus, 0)
      .toFixed(2),
  )

  const cards = [
    {
      label: 'Total Value at Risk',
      value: formatBdt(totalValueAtRisk),
      sub: 'Cost value of projected unsold stock',
      icon: Banknote,
      accent: totalValueAtRisk > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600',
    },
    {
      label: 'Critical / High Risk',
      value: String(criticalOrHighCount),
      sub: 'Valid batches needing action',
      icon: AlertTriangle,
      accent:
        criticalOrHighCount > 0 ? 'bg-orange-50 text-orange-700' : 'bg-slate-100 text-slate-600',
    },
    {
      label: 'Expired Write-Offs',
      value: String(expiredCount),
      sub: 'Locked from sale & donation',
      icon: AlertOctagon,
      accent: expiredCount > 0 ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600',
    },
    {
      label: 'Total Units at Risk',
      value: String(totalUnitsAtRisk),
      sub: 'Projected unsold before expiry',
      icon: Boxes,
      accent: totalUnitsAtRisk > 0 ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-600',
    },
  ]

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon
        return (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">{card.label}</span>
              <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${card.accent}`}>
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">{card.value}</p>
            <p className="mt-0.5 text-xs text-slate-500">{card.sub}</p>
          </div>
        )
      })}
    </div>
  )
}
