import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  actionLabel?: string
  actionTo?: string
  onAction?: () => void
}

/**
 * Consistent compact empty state with icon, heading, short explanation, and single next action.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#E5E7EB] bg-white px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECE7] text-[#E85040]">
        <Icon className="h-6 w-6" />
      </span>
      <h3 className="mt-4 text-base font-semibold text-[#1C2434]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#687181]">{description}</p>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="mt-5 inline-flex min-h-[40px] items-center justify-center rounded-[10px] bg-[#E85040] px-4 py-2 text-sm font-semibold text-white hover:bg-[#C63D30]"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && !actionTo && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex min-h-[40px] items-center justify-center rounded-[10px] bg-[#E85040] px-4 py-2 text-sm font-semibold text-white hover:bg-[#C63D30]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
