import type { Session, User } from '@supabase/supabase-js'
import { createContext } from 'react'
import type {
  FoodBank,
  Profile,
  PublicSignupRole,
  ShopMembershipWithShop,
} from '../types/database'

export interface SignUpInput {
  email: string
  password: string
  fullName: string
  phone?: string
  area?: string
  address?: string
  storeName?: string
  organizationName?: string
  registrationNumber?: string
  role: PublicSignupRole
}

export interface SignUpResult {
  error: string | null
  needsEmailConfirmation: boolean
}

export interface AuthContextValue {
  isConfigured: boolean
  loading: boolean
  session: Session | null
  user: User | null
  profile: Profile | null
  shopMembership: ShopMembershipWithShop | null
  foodBank: FoodBank | null
  authError: string | null
  signUp: (input: SignUpInput) => Promise<SignUpResult>
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  refreshAccountData: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
