import { ArrowLeft, Construction } from 'lucide-react'
import { Link } from 'react-router-dom'

interface StagePlaceholderPageProps {
  title: string
  stageLabel: string
  summary: string
  plannedItems: string[]
}

/**
 * Honest Stage 1 route placeholder explaining upcoming real functionality.
 */
export function StagePlaceholderPage({
  title,
  stageLabel,
  summary,
  plannedItems,
}: StagePlaceholderPageProps) {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
        <Construction className="h-3.5 w-3.5" />
        {stageLabel} · Not Connected Yet
      </div>

      <h1 className="mt-4 text-2xl font-bold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">{summary}</p>

      <div className="mt-6 rounded-xl border border-slate-100 bg-slate-50 p-4">
        <h2 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          Planned for this route
        </h2>
        <ul className="mt-2.5 space-y-2 text-sm text-slate-700">
          {plannedItems.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Overview
      </Link>
    </div>
  )
}
