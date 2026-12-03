import type { LucideIcon } from 'lucide-react'

export type StatusTone = 'coral' | 'peach' | 'neutral' | 'warning' | 'danger' | 'dark'

const TONE_CLASSES: Record<StatusTone, string> = {
  coral: 'border-[#E85040]/20 bg-[#FDECE7] text-[#C63D30]',
  peach: 'border-[#E85040]/25 bg-[#FDECE7] text-[#1C2434]',
  neutral: 'border-[#E5E7EB] bg-[#F8F9FC] text-[#687181]',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  danger: 'border-red-200 bg-red-50 text-[#B91C1C]',
  dark: 'border-[#1C2434]/15 bg-[#1C2434] text-white',
}

interface StatusBadgeProps {
  icon?: LucideIcon
  label: string
  tone?: StatusTone
}

/**
 * Accessible status indicator combining text label + icon (never relying on color alone).
 */
export function StatusBadge({ icon: Icon, label, tone = 'neutral' }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASSES[tone]}`}
    >
      {Icon && <Icon className="h-3 w-3 shrink-0" />}
      <span>{label}</span>
    </span>
  )
}
