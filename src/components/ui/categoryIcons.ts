import {
  Apple,
  Beef,
  CakeSlice,
  Carrot,
  Coffee,
  Cookie,
  Milk,
  Package,
  ShoppingBasket,
  Wheat,
  type LucideIcon,
} from 'lucide-react'

export function getCategoryIcon(categoryName?: string | null): LucideIcon {
  const key = (categoryName ?? '').toLowerCase()
  if (key.includes('fruit')) return Apple
  if (key.includes('veg')) return Carrot
  if (key.includes('dairy') || key.includes('milk')) return Milk
  if (key.includes('bak') || key.includes('bread')) return CakeSlice
  if (key.includes('meat') || key.includes('fish') || key.includes('poultry')) return Beef
  if (key.includes('bev') || key.includes('drink') || key.includes('juice')) return Coffee
  if (key.includes('snack')) return Cookie
  if (key.includes('rice') || key.includes('grain') || key.includes('flour')) return Wheat
  if (key.includes('groc')) return ShoppingBasket
  return Package
}
