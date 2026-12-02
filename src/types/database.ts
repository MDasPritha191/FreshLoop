export type UserRole = 'shopkeeper' | 'customer' | 'food_bank' | 'admin'
export type PublicSignupRole = 'shopkeeper' | 'customer' | 'food_bank'

export type ShopStatus = 'active' | 'under_review' | 'suspended'
export type ShopMemberRole = 'owner' | 'staff'
export type VerificationStatus = 'pending' | 'verified' | 'rejected'

export type BatchStatus = 'active' | 'depleted' | 'expired'
export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'card' | 'due'
export type RiskActionType = 'markdown_queued' | 'donation_queued' | 'discarded_expired'
export type RiskActionStatus = 'queued' | 'published' | 'completed' | 'cancelled'
export type DiscountListingStatus = 'active' | 'paused' | 'sold_out' | 'expired' | 'cancelled'
export type DiscountOrderStatus = 'reserved' | 'picked_up' | 'cancelled' | 'expired'
export type DonationOfferStatus = 'open' | 'fully_claimed' | 'closed' | 'expired'
export type DonationClaimStatus =
  | 'pending_approval'
  | 'approved_reserved'
  | 'collected'
  | 'rejected'
  | 'cancelled'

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

export interface Category {
  id: string
  name: string
  icon_name: string
  default_shelf_life_days: number
  created_at: string
}

export interface Product {
  id: string
  shop_id: string
  category_id: string
  name: string
  unit: string
  package_size: number
  package_unit: string
  default_selling_price: number
  low_stock_threshold: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface InventoryBatch {
  id: string
  shop_id: string
  product_id: string
  batch_code: string
  physical_quantity: number
  reserved_quantity: number
  available_quantity: number
  cost_price_per_unit: number
  selling_price_per_unit: number
  purchased_date: string
  expiry_date: string
  status: BatchStatus
  created_at: string
  updated_at: string
}

export interface SalesTransaction {
  id: string
  shop_id: string
  product_id: string
  batch_id: string
  quantity_sold: number
  unit_price: number
  total_amount: number
  payment_method: PaymentMethod
  customer_note: string | null
  sold_by: string
  created_at: string
}

export interface BatchRiskAction {
  id: string
  shop_id: string
  batch_id: string
  product_id: string
  action_type: RiskActionType
  recommended_discount_pct: number | null
  suggested_price: number | null
  quantity_flagged: number
  status: RiskActionStatus
  notes: string | null
  created_by: string
  created_at: string
}

export interface DiscountListing {
  id: string
  shop_id: string
  product_id: string
  batch_id: string
  risk_action_id: string | null
  original_unit_price: number
  discounted_unit_price: number
  discount_percent: number
  listed_quantity: number
  claimed_quantity: number
  pickup_deadline: string
  pickup_instructions: string | null
  status: DiscountListingStatus
  created_by: string
  created_at: string
  updated_at: string
}

export interface DiscountOrder {
  id: string
  order_code: string
  listing_id: string
  shop_id: string
  batch_id: string
  customer_id: string
  quantity: number
  unit_price: number
  total_amount: number
  status: DiscountOrderStatus
  pickup_by: string
  customer_note: string | null
  confirmed_by: string | null
  picked_up_at: string | null
  cancelled_at: string | null
  created_at: string
}

export interface DonationOffer {
  id: string
  shop_id: string
  product_id: string
  batch_id: string
  risk_action_id: string | null
  offered_quantity: number
  claimed_quantity: number
  estimated_retail_value: number
  collection_deadline: string
  pickup_instructions: string | null
  status: DonationOfferStatus
  created_by: string
  created_at: string
  updated_at: string
}

export interface DonationClaim {
  id: string
  claim_code: string
  offer_id: string
  shop_id: string
  batch_id: string
  food_bank_id: string
  requested_by: string
  quantity: number
  status: DonationClaimStatus
  pickup_window_note: string | null
  approved_by: string | null
  approved_at: string | null
  collected_by: string | null
  collected_at: string | null
  cancelled_at: string | null
  created_at: string
}

export type ReviewTargetType = 'shop' | 'food_bank'

export interface Review {
  id: string
  reviewer_id: string
  reviewer_name: string
  reviewer_role: 'customer' | 'food_bank'
  target_type: ReviewTargetType
  target_shop_id: string | null
  target_food_bank_id: string | null
  target_name: string
  rating: number
  comment: string
  created_at: string
  updated_at: string
}
