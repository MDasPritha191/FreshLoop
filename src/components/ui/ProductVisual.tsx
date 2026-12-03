import {
  Apple,
  Beef,
  CakeSlice,
  Carrot,
  Coffee,
  Cookie,
  Milk,
  ShoppingBasket,
  Wheat,
  type LucideIcon,
} from 'lucide-react'

interface CategoryTheme {
  icon: LucideIcon
  surface: string
  badgeBg: string
  iconColor: string
}

const CATEGORY_THEMES: Record<string, CategoryTheme> = {
  fruit: {
    icon: Apple,
    surface: 'from-[#FDECE7] to-[#FFF6F3]',
    badgeBg: 'bg-white/90',
    iconColor: 'text-[#E85040]',
  },
  vegetable: {
    icon: Carrot,
    surface: 'from-[#FEF3C7]/60 to-[#FFFBEB]',
    badgeBg: 'bg-white/90',
    iconColor: 'text-[#D97706]',
  },
  dairy: {
    icon: Milk,
    surface: 'from-[#F1F5F9] to-[#F8FAFC]',
    badgeBg: 'bg-white/90',
    iconColor: 'text-[#1C2434]',
  },
  bakery: {
    icon: CakeSlice,
    surface: 'from-[#FDECE7]/80 to-[#FEF3C7]/40',
    badgeBg: 'bg-white/90',
    iconColor: 'text-[#C63D30]',
  },
  meat: {
    icon: Beef,
    surface: 'from-[#FDECE7] to-[#FFF5F5]',
    badgeBg: 'bg-white/90',
    iconColor: 'text-[#B91C1C]',
  },
  beverage: {
    icon: Coffee,
    surface: 'from-[#F8F9FC] to-[#F1F5F9]',
    badgeBg: 'bg-white/90',
    iconColor: 'text-[#687181]',
  },
  snack: {
    icon: Cookie,
    surface: 'from-[#FEF3C7]/70 to-[#FDECE7]/50',
    badgeBg: 'bg-white/90',
    iconColor: 'text-[#C63D30]',
  },
  grain: {
    icon: Wheat,
    surface: 'from-[#FEF3C7]/60 to-[#F8F9FC]',
    badgeBg: 'bg-white/90',
    iconColor: 'text-[#B45309]',
  },
  grocery: {
    icon: ShoppingBasket,
    surface: 'from-[#FDECE7]/70 to-[#F8F9FC]',
    badgeBg: 'bg-white/90',
    iconColor: 'text-[#E85040]',
  },
}

function resolveCategoryTheme(categoryName?: string | null): CategoryTheme {
  const key = (categoryName ?? '').toLowerCase()
  if (key.includes('fruit')) return CATEGORY_THEMES.fruit
  if (key.includes('veg')) return CATEGORY_THEMES.vegetable
  if (key.includes('dairy') || key.includes('milk')) return CATEGORY_THEMES.dairy
  if (key.includes('bak') || key.includes('bread')) return CATEGORY_THEMES.bakery
  if (key.includes('meat') || key.includes('fish') || key.includes('poultry')) return CATEGORY_THEMES.meat
  if (key.includes('bev') || key.includes('drink') || key.includes('juice')) return CATEGORY_THEMES.beverage
  if (key.includes('snack')) return CATEGORY_THEMES.snack
  if (key.includes('rice') || key.includes('grain') || key.includes('flour')) return CATEGORY_THEMES.grain
  return CATEGORY_THEMES.grocery
}

interface ProductVisualProps {
  productName: string
  categoryName?: string | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/**
 * Consistent aspect-locked visual frame for products matching the warm editorial FreshLoop palette.
 */
export function ProductVisual({
  productName,
  categoryName,
  size = 'md',
  className = '',
}: ProductVisualProps) {
  const theme = resolveCategoryTheme(categoryName)
  const Icon = theme.icon
  const iconCls = size === 'lg' ? 'h-14 w-14' : size === 'sm' ? 'h-6 w-6' : 'h-10 w-10'
  const ringCls = size === 'lg' ? 'h-24 w-24' : size === 'sm' ? 'h-11 w-11' : 'h-16 w-16'

  return (
    <div
      role="img"
      aria-label={productName}
      className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${theme.surface} ${className}`}
    >
      <div
        className={`flex items-center justify-center rounded-2xl ${theme.badgeBg} shadow-xs ${ringCls}`}
      >
        <Icon className={`${iconCls} ${theme.iconColor}`} strokeWidth={1.75} />
      </div>
    </div>
  )
}

/**
 * Deterministic warm store cover and monogram badge for restaurant-style store cards and profiles.
 */
export function StoreCoverVisual({
  storeName,
  area,
  compact = false,
}: {
  storeName: string
  area: string
  compact?: boolean
}) {
  const initials = storeName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'FL'

  return (
    <div
      className={`relative w-full overflow-hidden bg-gradient-to-r from-[#FDECE7] via-[#FFF4F0] to-[#F8F9FC] ${
        compact ? 'h-24' : 'h-32 sm:h-40'
      }`}
    >
      <div className="flex h-full items-center justify-between px-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#E85040]/15 bg-white text-base font-bold text-[#E85040] shadow-xs sm:h-14 sm:w-14 sm:text-lg">
            {initials}
          </div>
          <div className="min-w-0">
            <span className="inline-block rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#C63D30]">
              {area}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
