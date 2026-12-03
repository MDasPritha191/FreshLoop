import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type { FoodBank, Profile, Shop, ShopMembershipWithShop } from '../types/database'
import { AuthContext, type SignUpInput, type SignUpResult } from './authStore'

interface AccountSnapshot {
  profile: Profile | null
  shopMembership: ShopMembershipWithShop | null
  foodBank: FoodBank | null
  error: string | null
}

async function loadAccountSnapshot(userId: string): Promise<AccountSnapshot> {
  const client = supabase
  if (!client) {
    return { profile: null, shopMembership: null, foodBank: null, error: null }
  }

  const { data: profileRow, error: profileError } = await client
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle<Profile>()

  if (profileError) {
    return { profile: null, shopMembership: null, foodBank: null, error: profileError.message }
  }

  if (!profileRow) {
    return {
      profile: null,
      shopMembership: null,
      foodBank: null,
      error:
        'Signed in, but no profile row exists in public.profiles for this user. Run the Stage 2 SQL migration or backfill your profile row in Supabase SQL Editor.',
    }
  }

  if (profileRow.role === 'shopkeeper') {
    const { data: memberRow, error: memberError } = await client
      .from('shop_members')
      .select('id, shop_id, user_id, member_role, created_at, shop:shops(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle<{
        id: string
        shop_id: string
        user_id: string
        member_role: 'owner' | 'staff'
        created_at: string
        shop: Shop | Shop[] | null
      }>()

    if (memberError) {
      return { profile: profileRow, shopMembership: null, foodBank: null, error: memberError.message }
    }

    const shopData = memberRow?.shop
      ? Array.isArray(memberRow.shop)
        ? memberRow.shop[0]
        : memberRow.shop
      : null

    return {
      profile: profileRow,
      shopMembership:
        memberRow && shopData
          ? {
              id: memberRow.id,
              shop_id: memberRow.shop_id,
              user_id: memberRow.user_id,
              member_role: memberRow.member_role,
              created_at: memberRow.created_at,
              shop: shopData,
            }
          : null,
      foodBank: null,
      error: null,
    }
  }

  if (profileRow.role === 'food_bank') {
    const { data: fbRow, error: fbError } = await client
      .from('food_banks')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle<FoodBank>()

    return {
      profile: profileRow,
      shopMembership: null,
      foodBank: fbError ? null : (fbRow ?? null),
      error: fbError ? fbError.message : null,
    }
  }

  return { profile: profileRow, shopMembership: null, foodBank: null, error: null }
}

/**
 * Provides live Supabase authentication state and the user's FreshLoop role/organization records.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessionLoaded, setSessionLoaded] = useState<boolean>(!isSupabaseConfigured)
  const [session, setSession] = useState<Session | null>(null)
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [shopMembership, setShopMembership] = useState<ShopMembershipWithShop | null>(null)
  const [foodBank, setFoodBank] = useState<FoodBank | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)

  const clearOrgState = useCallback(() => {
    setProfile(null)
    setShopMembership(null)
    setFoodBank(null)
    setAuthError(null)
  }, [])

  const applySnapshot = useCallback((userId: string, snapshot: AccountSnapshot) => {
    setProfile(snapshot.profile)
    setShopMembership(snapshot.shopMembership)
    setFoodBank(snapshot.foodBank)
    setAuthError(snapshot.error)
    setLoadedForUserId(userId)
  }, [])

  // Subscribe to Supabase Auth session changes ONLY (no DB calls inside onAuthStateChange)
  useEffect(() => {
    const client = supabase
    if (!client) return

    let isMounted = true

    void client.auth.getSession().then(({ data, error }) => {
      if (!isMounted) return
      if (error) {
        setAuthError(error.message)
      }
      setSession(data.session ?? null)
      setSessionLoaded(true)
    })

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return
      setSession(nextSession)
      setSessionLoaded(true)
      if (!nextSession) {
        setLoadedForUserId(null)
        clearOrgState()
      }
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [clearOrgState])

  // Load profile and org membership whenever the signed-in user changes
  const activeUserId = session?.user?.id ?? null
  useEffect(() => {
    if (!supabase || !activeUserId) return

    let isMounted = true
    void loadAccountSnapshot(activeUserId)
      .then((snapshot) => {
        if (!isMounted) return
        applySnapshot(activeUserId, snapshot)
      })
      .catch((err: unknown) => {
        if (!isMounted) return
        setAuthError(err instanceof Error ? err.message : 'Failed to load account profile.')
        setLoadedForUserId(activeUserId)
      })

    return () => {
      isMounted = false
    }
  }, [activeUserId, applySnapshot])

  const signUp = useCallback(async (input: SignUpInput): Promise<SignUpResult> => {
    const client = supabase
    if (!client) {
      return {
        error: 'Supabase is not configured yet. Please fill in .env.local first.',
        needsEmailConfirmation: false,
      }
    }

    const { data, error } = await client.auth.signUp({
      email: input.email.trim(),
      password: input.password,
      options: {
        data: {
          full_name: input.fullName.trim(),
          phone: input.phone?.trim() || null,
          area: input.area?.trim() || null,
          role: input.role,
        },
      },
    })

    if (error) {
      return { error: error.message, needsEmailConfirmation: false }
    }

    const signedUpUserId = data.session?.user?.id ?? null

    if (signedUpUserId) {
      if (input.role === 'shopkeeper' && input.storeName?.trim()) {
        await client.from('shops').insert({
          name: input.storeName.trim(),
          area: input.area?.trim() || 'Dhaka',
          address: input.address?.trim() || input.area?.trim() || 'Address pending',
          phone: input.phone?.trim() || '01000000000',
          critical_threshold_days: 2,
          warning_threshold_days: 5,
          created_by: signedUpUserId,
        })
      } else if (input.role === 'food_bank' && input.organizationName?.trim()) {
        await client.from('food_banks').insert({
          user_id: signedUpUserId,
          organization_name: input.organizationName.trim(),
          registration_number: input.registrationNumber?.trim() || null,
          contact_person: input.fullName.trim(),
          phone: input.phone?.trim() || '01000000000',
          area: input.area?.trim() || 'Dhaka',
          address: input.address?.trim() || input.area?.trim() || 'Address pending',
        })
      }
    } else if (input.role === 'shopkeeper' || input.role === 'food_bank') {
      try {
        window.localStorage.setItem(
          `freshloop_pending_setup_${input.email.trim().toLowerCase()}`,
          JSON.stringify({
            role: input.role,
            storeName: input.storeName?.trim() || '',
            organizationName: input.organizationName?.trim() || '',
            registrationNumber: input.registrationNumber?.trim() || '',
            fullName: input.fullName.trim(),
            phone: input.phone?.trim() || '',
            area: input.area?.trim() || '',
            address: input.address?.trim() || '',
          }),
        )
      } catch {
        // Ignore storage failure cleanly
      }
    }

    return {
      error: null,
      needsEmailConfirmation: !data.session,
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const client = supabase
    if (!client) {
      return { error: 'Supabase is not configured yet. Please fill in .env.local first.' }
    }

    const { error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    return { error: error ? error.message : null }
  }, [])

  const signOut = useCallback(async () => {
    const client = supabase
    if (!client) return
    await client.auth.signOut()
    setSession(null)
    setLoadedForUserId(null)
    clearOrgState()
  }, [clearOrgState])

  const refreshAccountData = useCallback(async () => {
    if (activeUserId) {
      const snapshot = await loadAccountSnapshot(activeUserId)
      applySnapshot(activeUserId, snapshot)
    }
  }, [activeUserId, applySnapshot])

  const loading = !sessionLoaded || Boolean(activeUserId && loadedForUserId !== activeUserId)

  return (
    <AuthContext.Provider
      value={{
        isConfigured: isSupabaseConfigured,
        loading,
        session,
        user: session?.user ?? null,
        profile,
        shopMembership,
        foodBank,
        authError,
        signUp,
        signIn,
        signOut,
        refreshAccountData,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
