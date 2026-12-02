import type { UserRole } from '../types/database'

/**
 * Returns the primary landing dashboard path for a given FreshLoop role.
 */
export function getDefaultRouteForRole(role: UserRole | undefined): string {
  switch (role) {
    case 'shopkeeper':
      return '/shop'
    case 'food_bank':
      return '/redistribution'
    case 'admin':
      return '/admin'
    case 'customer':
    default:
      return '/marketplace'
  }
}
