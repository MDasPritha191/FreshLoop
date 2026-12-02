export type UserRole = 'shopkeeper' | 'customer' | 'food_bank' | 'admin'
export type PublicSignupRole = 'shopkeeper' | 'customer' | 'food_bank'

export type ShopStatus = 'active' | 'under_review' | 'suspended'
export type ShopMemberRole = 'owner' | 'staff'
export type VerificationStatus = 'pending' | 'verified' | 'rejected'

export interface Profile {
  id: string
  email: string
  full_name: string
  phone: string | null
  area: string | null
  role: UserRole
  created_at: string
  updated_at: string
}

export interface Shop {
  id: string
  name: string
  area: string
  address: string
  phone: string
  status: ShopStatus
  critical_threshold_days: number
  warning_threshold_days: number
  created_by: string
  created_at: string
  updated_at: string
}

export interface ShopMember {
  id: string
  shop_id: string
  user_id: string
  member_role: ShopMemberRole
  created_at: string
}

export interface ShopMembershipWithShop extends ShopMember {
  shop: Shop
}

export interface FoodBank {
  id: string
  user_id: string
  organization_name: string
  registration_number: string | null
  contact_person: string
  phone: string
  area: string
  address: string
  verification_status: VerificationStatus
  rejection_reason: string | null
  verified_by: string | null
  verified_at: string | null
  created_at: string
  updated_at: string
}
