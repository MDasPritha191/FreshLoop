import {
  CheckCircle2,
  HeartHandshake,
  Loader2,
  MessageSquarePlus,
  Search,
  ShieldCheck,
  Star,
  Store,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'
import type { FoodBank, Review, ReviewTargetType, Shop } from '../../types/database'
import { buildFoodBankRatingMap, buildShopRatingMap } from './reviewUtils'

interface ReviewsSnapshot {
  shops: Shop[]
  foodBanks: FoodBank[]
  reviews: Review[]
  error: string | null
}

async function loadReviewsSnapshot(isAuthenticated: boolean): Promise<ReviewsSnapshot> {
  const client = supabase
  if (!client) {
    return { shops: [], foodBanks: [], reviews: [], error: null }
  }

  const [revRes, shopRes, fbRes] = await Promise.all([
    client.from('reviews').select('*').order('updated_at', { ascending: false }),
    isAuthenticated
      ? client.from('shops').select('*').eq('status', 'active').order('name', { ascending: true })
      : Promise.resolve({ data: [] as Shop[], error: null }),
    isAuthenticated
      ? client
          .from('food_banks')
          .select('*')
          .eq('verification_status', 'verified')
          .order('organization_name', { ascending: true })
      : Promise.resolve({ data: [] as FoodBank[], error: null }),
  ])

  const error =
    revRes.error?.message ?? shopRes.error?.message ?? fbRes.error?.message ?? null

  return {
    shops: (shopRes.data as Shop[] | null) ?? [],
    foodBanks: (fbRes.data as FoodBank[] | null) ?? [],
    reviews: (revRes.data as Review[] | null) ?? [],
    error,
  }
}

function StarRow({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  const cls = size === 'md' ? 'h-5 w-5' : 'h-3.5 w-3.5'
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`${cls} ${
            value <= Math.round(rating)
              ? 'fill-amber-400 text-amber-500'
              : 'fill-slate-100 text-slate-300'
          }`}
        />
      ))}
    </span>
  )
}

type DirectoryFilter = 'all' | 'shop' | 'food_bank'

/**
 * Community Trust & Reviews hub:
 * - Customers can rate and review both active Shops and verified Food Banks.
 * - Verified Food Banks can rate and review active Shops only.
 * - All roles can inspect partner ratings and written reviews to build trust.
 */
export function ReviewsSection() {
  const { user, profile, foodBank } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const preselectedTypeParam = searchParams.get('type')
  const preselectedShopId = searchParams.get('shopId') ?? ''
  const preselectedFbId = searchParams.get('foodBankId') ?? ''

  const [snapshot, setSnapshot] = useState<ReviewsSnapshot>({
    shops: [],
    foodBanks: [],
    reviews: [],
    error: null,
  })
  const [loadedKey, setLoadedKey] = useState<string | null>(null)

  const [filterType, setFilterType] = useState<DirectoryFilter>(() =>
    preselectedTypeParam === 'shop' || preselectedTypeParam === 'food_bank'
      ? preselectedTypeParam
      : 'all',
  )
  const [selectedEntityFilter, setSelectedEntityFilter] = useState<string>(() =>
    preselectedShopId || preselectedFbId || 'all',
  )
  const [searchTerm, setSearchTerm] = useState('')

  // Form state
  const isCustomer = profile?.role === 'customer'
  const isVerifiedFoodBank =
    profile?.role === 'food_bank' && foodBank?.verification_status === 'verified'
  const canWriteReviews = Boolean(user && (isCustomer || isVerifiedFoodBank))

  const [targetType, setTargetType] = useState<ReviewTargetType>(() =>
    preselectedTypeParam === 'food_bank' ? 'food_bank' : 'shop',
  )
  const [targetId, setTargetId] = useState<string>(() => preselectedShopId || preselectedFbId || '')
  const [rating, setRating] = useState<number>(5)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [formSuccess, setFormSuccess] = useState<string | null>(null)

  const currentKey = user ? `auth:${user.id}` : 'anon'

  const refreshReviews = useCallback(async () => {
    const snap = await loadReviewsSnapshot(Boolean(user))
    setSnapshot(snap)
    setLoadedKey(user ? `auth:${user.id}` : 'anon')
  }, [user])

  useEffect(() => {
    if (!supabase) return
    let active = true
    void loadReviewsSnapshot(Boolean(user)).then((snap) => {
      if (!active) return
      setSnapshot(snap)
      setLoadedKey(currentKey)
    })
    return () => {
      active = false
    }
  }, [currentKey, user])

  // Food banks can ONLY review shops; normalize targetType safely if role is food_bank
  const effectiveTargetType: ReviewTargetType = isVerifiedFoodBank ? 'shop' : targetType

  const availableTargets = useMemo(() => {
    if (effectiveTargetType === 'shop') {
      return snapshot.shops.map((s) => ({
        id: s.id,
        name: s.name,
        subtitle: `${s.area} · ${s.address}`,
      }))
    }
    return snapshot.foodBanks.map((fb) => ({
      id: fb.id,
      name: fb.organization_name,
      subtitle: `${fb.area} · ${fb.address}`,
    }))
  }, [effectiveTargetType, snapshot.foodBanks, snapshot.shops])

  const effectiveTargetId = useMemo(() => {
    if (targetId && availableTargets.some((t) => t.id === targetId)) {
      return targetId
    }
    return availableTargets[0]?.id ?? ''
  }, [availableTargets, targetId])

  const existingUserReview = useMemo(() => {
    if (!user || !effectiveTargetId) return null
    return (
      snapshot.reviews.find((r) => {
        if (r.reviewer_id !== user.id || r.target_type !== effectiveTargetType) return false
        return effectiveTargetType === 'shop'
          ? r.target_shop_id === effectiveTargetId
          : r.target_food_bank_id === effectiveTargetId
      }) ?? null
    )
  }, [effectiveTargetId, effectiveTargetType, snapshot.reviews, user])

  const shopRatingMap = useMemo(() => buildShopRatingMap(snapshot.reviews), [snapshot.reviews])
  const fbRatingMap = useMemo(() => buildFoodBankRatingMap(snapshot.reviews), [snapshot.reviews])

  const startReviewForTarget = (type: ReviewTargetType, id: string) => {
    if (isVerifiedFoodBank && type !== 'shop') return
    setTargetType(type)
    setTargetId(id)
    setFormError(null)
    setFormSuccess(null)

    const prev = user
      ? snapshot.reviews.find((r) => {
          if (r.reviewer_id !== user.id || r.target_type !== type) return false
          return type === 'shop' ? r.target_shop_id === id : r.target_food_bank_id === id
        })
      : undefined
    if (prev) {
      setRating(prev.rating)
      setComment(prev.comment)
    } else {
      setRating(5)
      setComment('')
    }

    const formEl = document.getElementById('review-composer')
    formEl?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user || !canWriteReviews || !effectiveTargetId) return

    setFormError(null)
    setFormSuccess(null)

    const trimmed = comment.trim()
    if (trimmed.length < 3) {
      setFormError('Please write a brief review of at least 3 characters.')
      return
    }

    if (isVerifiedFoodBank && effectiveTargetType !== 'shop') {
      setFormError('Food banks can only rate and review shops.')
      return
    }

    const targetMeta = availableTargets.find((t) => t.id === effectiveTargetId)

    setSubmitting(true)
    try {
      if (existingUserReview) {
        const { error } = await supabase
          .from('reviews')
          .update({
            rating,
            comment: trimmed,
          })
          .eq('id', existingUserReview.id)

        if (error) {
          setFormError(error.message)
          return
        }
        setFormSuccess(`Updated your review for ${targetMeta?.name ?? 'partner'}.`)
      } else {
        const { error } = await supabase.from('reviews').insert({
          reviewer_id: user.id,
          reviewer_name: profile?.full_name || profile?.email || 'Member',
          reviewer_role: isVerifiedFoodBank ? 'food_bank' : 'customer',
          target_type: effectiveTargetType,
          target_shop_id: effectiveTargetType === 'shop' ? effectiveTargetId : null,
          target_food_bank_id: effectiveTargetType === 'food_bank' ? effectiveTargetId : null,
          target_name: targetMeta?.name ?? 'FreshLoop Partner',
          rating,
          comment: trimmed,
        })

        if (error) {
          setFormError(error.message)
          return
        }
        setFormSuccess(`Thank you! Your review for ${targetMeta?.name ?? 'partner'} is now live.`)
        setComment('')
      }

      await refreshReviews()
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteReview = async (rev: Review) => {
    if (!supabase || !user) return
    setDeletingId(rev.id)
    setFormError(null)
    setFormSuccess(null)

    const { error } = await supabase.from('reviews').delete().eq('id', rev.id)
    setDeletingId(null)

    if (error) {
      setFormError(error.message)
      return
    }
    setFormSuccess(`Removed review for ${rev.target_name}.`)
    await refreshReviews()
  }

  const filteredReviews = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return snapshot.reviews.filter((rev) => {
      if (filterType !== 'all' && rev.target_type !== filterType) return false
      if (selectedEntityFilter !== 'all') {
        const matchesId =
          rev.target_shop_id === selectedEntityFilter ||
          rev.target_food_bank_id === selectedEntityFilter
        if (!matchesId) return false
      }
      if (!q) return true
      return (
        rev.target_name.toLowerCase().includes(q) ||
        rev.reviewer_name.toLowerCase().includes(q) ||
        rev.comment.toLowerCase().includes(q)
      )
    })
  }, [filterType, searchTerm, selectedEntityFilter, snapshot.reviews])

  const filteredShops = useMemo(() => {
    if (filterType === 'food_bank') return []
    const q = searchTerm.trim().toLowerCase()
    return snapshot.shops.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.area.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q),
    )
  }, [filterType, searchTerm, snapshot.shops])

  const filteredFoodBanks = useMemo(() => {
    if (filterType === 'shop') return []
    const q = searchTerm.trim().toLowerCase()
    return snapshot.foodBanks.filter(
      (fb) =>
        !q ||
        fb.organization_name.toLowerCase().includes(q) ||
        fb.area.toLowerCase().includes(q) ||
        fb.address.toLowerCase().includes(q),
    )
  }, [filterType, searchTerm, snapshot.foodBanks])

  const loading = Boolean(supabase && loadedKey !== currentKey)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Star className="h-6 w-6 fill-amber-400 text-amber-500" />
            </span>
            <div>
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
                Community Trust &amp; Reviews
              </h1>
              <p className="text-xs text-slate-600 sm:text-sm">
                Transparent ratings to build accountability across shops and verified food banks.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Customers rate Shops &amp; Food Banks
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1.5 font-semibold text-sky-900">
              <HeartHandshake className="h-3.5 w-3.5" />
              Verified Food Banks rate Shops
            </span>
          </div>
        </div>
      </div>

      {snapshot.error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {snapshot.error}
        </div>
      )}

      {formError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {formError}
        </div>
      )}

      {formSuccess && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{formSuccess}</span>
        </div>
      )}

      {/* Review Composer (Role-Enforced) */}
      <div
        id="review-composer"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
      >
        {!user ? (
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-slate-900">Want to leave a rating?</h2>
              <p className="text-xs text-slate-600 sm:text-sm">
                Sign in with a Customer or Verified Food Bank account to submit verified ratings and
                reviews.
              </p>
            </div>
            <Link
              to="/auth"
              className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Sign In to Review
            </Link>
          </div>
        ) : !canWriteReviews ? (
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {profile?.role === 'food_bank'
                  ? 'Verification Required to Post Reviews'
                  : 'Read-Only Trust View'}
              </h2>
              <p className="text-xs text-slate-600 sm:text-sm">
                {profile?.role === 'food_bank'
                  ? 'Your food bank account must be approved by an administrator before you can rate and review shops.'
                  : profile?.role === 'shopkeeper'
                    ? 'Shopkeepers can view community ratings and customer/food-bank feedback here.'
                    : 'Administrators can monitor trust scores across FreshLoop and moderate reviews if needed.'}
              </p>
            </div>
            {profile?.role === 'food_bank' && (
              <Link
                to="/redistribution"
                className="shrink-0 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Check Verification Status
              </Link>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmitReview} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="h-5 w-5 text-emerald-700" />
                <h2 className="text-base font-bold text-slate-900">
                  {existingUserReview ? 'Edit Your Review' : 'Rate & Review a Partner'}
                </h2>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {isVerifiedFoodBank
                  ? 'Verified Food Bank · Shops Only'
                  : 'Customer · Shops & Verified Food Banks'}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {isCustomer ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Who are you reviewing?
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTargetType('shop')
                        setTargetId('')
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        effectiveTargetType === 'shop'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Store className="h-3.5 w-3.5" />
                      Shop
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetType('food_bank')
                        setTargetId('')
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        effectiveTargetType === 'food_bank'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <HeartHandshake className="h-3.5 w-3.5" />
                      Food Bank
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700">Review Target</label>
                  <div className="mt-1 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                    <Store className="h-4 w-4 text-emerald-700" />
                    Donor Shop (Food banks review shops only)
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="reviewTargetSelect" className="block text-xs font-medium text-slate-700">
                  Select {effectiveTargetType === 'shop' ? 'Shop' : 'Verified Food Bank'}
                </label>
                <select
                  id="reviewTargetSelect"
                  value={effectiveTargetId}
                  onChange={(e) => {
                    const nextId = e.target.value
                    setTargetId(nextId)
                    const prev = snapshot.reviews.find((r) => {
                      if (r.reviewer_id !== user.id || r.target_type !== effectiveTargetType) {
                        return false
                      }
                      return effectiveTargetType === 'shop'
                        ? r.target_shop_id === nextId
                        : r.target_food_bank_id === nextId
                    })
                    if (prev) {
                      setRating(prev.rating)
                      setComment(prev.comment)
                    }
                  }}
                  disabled={availableTargets.length === 0}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                >
                  {availableTargets.length === 0 ? (
                    <option value="">
                      No {effectiveTargetType === 'shop' ? 'active shops' : 'verified food banks'} found
                    </option>
                  ) : (
                    availableTargets.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} — {item.subtitle}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700">Your Rating</span>
              <div className="mt-1.5 flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    className="rounded-lg p-1 transition-transform hover:scale-110"
                    aria-label={`Rate ${value} star${value > 1 ? 's' : ''}`}
                  >
                    <Star
                      className={`h-7 w-7 ${
                        value <= rating
                          ? 'fill-amber-400 text-amber-500'
                          : 'fill-slate-100 text-slate-300'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-1 text-xs font-semibold text-slate-700">{rating} / 5</span>
              </div>
            </div>

            <div>
              <label htmlFor="reviewComment" className="block text-xs font-medium text-slate-700">
                Your Review
              </label>
              <textarea
                id="reviewComment"
                rows={3}
                required
                minLength={3}
                maxLength={1000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  effectiveTargetType === 'shop'
                    ? 'Share food freshness, accurate stock, pickup smoothness, or friendliness...'
                    : 'Share transparency, community distribution speed, or pickup reliability...'
                }
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">
                {existingUserReview
                  ? 'You already reviewed this partner—submitting updates your existing review.'
                  : 'One verified review per partner; you can edit it anytime.'}
              </p>
              <button
                type="submit"
                disabled={submitting || !effectiveTargetId}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {existingUserReview ? 'Update Review' : 'Submit Review'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search shop, food bank, reviewer, or comment..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'shop', label: 'Shops' },
              { key: 'food_bank', label: 'Food Banks' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setFilterType(tab.key)
                setSelectedEntityFilter('all')
                setSearchParams(tab.key === 'all' ? {} : { type: tab.key })
              }}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                filterType === tab.key
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex min-h-[20vh] items-center justify-center text-sm text-slate-600">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
          Loading trust ratings &amp; reviews...
        </div>
      ) : (
        <>
          {/* Partner Ratings Directory (visible when signed in) */}
          {user && (filteredShops.length > 0 || filteredFoodBanks.length > 0) && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Partner Ratings Directory</h2>
                {selectedEntityFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedEntityFilter('all')}
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Show reviews for all partners
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredShops.map((shop) => {
                  const summary = shopRatingMap[shop.id]
                  const isFocused = selectedEntityFilter === shop.id
                  return (
                    <div
                      key={`shop-${shop.id}`}
                      className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-xs ${
                        isFocused ? 'border-emerald-500 ring-1 ring-emerald-500' : 'border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <Store className="h-3 w-3" />
                            Shop
                          </span>
                          {summary ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                              {summary.average.toFixed(1)} ({summary.count})
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">No reviews yet</span>
                          )}
                        </div>
                        <h3 className="mt-2 font-bold text-slate-900">{shop.name}</h3>
                        <p className="text-xs text-slate-600">
                          {shop.area} · {shop.address}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedEntityFilter((prev) => (prev === shop.id ? 'all' : shop.id))
                          }
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {isFocused ? 'All Reviews' : 'View Reviews'}
                        </button>
                        {canWriteReviews && (
                          <button
                            type="button"
                            onClick={() => startReviewForTarget('shop', shop.id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Rate Shop
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}

                {filteredFoodBanks.map((fb) => {
                  const summary = fbRatingMap[fb.id]
                  const isFocused = selectedEntityFilter === fb.id
                  return (
                    <div
                      key={`fb-${fb.id}`}
                      className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-xs ${
                        isFocused ? 'border-emerald-500 ring-1 ring-emerald-500' : 'border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-900">
                            <HeartHandshake className="h-3 w-3" />
                            Verified Food Bank
                          </span>
                          {summary ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                              {summary.average.toFixed(1)} ({summary.count})
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">No reviews yet</span>
                          )}
                        </div>
                        <h3 className="mt-2 font-bold text-slate-900">{fb.organization_name}</h3>
                        <p className="text-xs text-slate-600">
                          {fb.area} · {fb.address}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedEntityFilter((prev) => (prev === fb.id ? 'all' : fb.id))
                          }
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {isFocused ? 'All Reviews' : 'View Reviews'}
                        </button>
                        {isCustomer && (
                          <button
                            type="button"
                            onClick={() => startReviewForTarget('food_bank', fb.id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Rate Food Bank
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* Reviews Feed */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Verified Reviews ({filteredReviews.length})
            </h2>

            {filteredReviews.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <p className="font-semibold text-slate-900">No reviews match this filter yet</p>
                <p className="mt-1 text-sm text-slate-500">
                  Be the first customer or verified food bank to leave honest feedback above.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {filteredReviews.map((rev) => {
                  const canEditOrDelete = Boolean(
                    user && (rev.reviewer_id === user.id || profile?.role === 'admin'),
                  )
                  return (
                    <div
                      key={rev.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                rev.target_type === 'shop'
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-sky-50 text-sky-900'
                              }`}
                            >
                              {rev.target_type === 'shop' ? (
                                <Store className="h-3 w-3" />
                              ) : (
                                <HeartHandshake className="h-3 w-3" />
                              )}
                              {rev.target_type === 'shop' ? 'Shop' : 'Verified Food Bank'}
                            </span>
                            <span className="font-bold text-slate-900">{rev.target_name}</span>
                          </div>
                          <StarRow rating={rev.rating} />
                        </div>

                        <p className="text-sm text-slate-700">{rev.comment}</p>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                        <div>
                          By <strong className="text-slate-700">{rev.reviewer_name}</strong>{' '}
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 uppercase">
                            {rev.reviewer_role === 'food_bank' ? 'Verified Food Bank' : 'Customer'}
                          </span>{' '}
                          ·{' '}
                          {new Date(rev.updated_at).toLocaleDateString('en-BD', {
                            dateStyle: 'medium',
                          })}
                        </div>

                        {canEditOrDelete && (
                          <div className="flex items-center gap-2">
                            {rev.reviewer_id === user?.id && (
                              <button
                                type="button"
                                onClick={() =>
                                  startReviewForTarget(
                                    rev.target_type,
                                    (rev.target_type === 'shop'
                                      ? rev.target_shop_id
                                      : rev.target_food_bank_id) ?? '',
                                  )
                                }
                                className="font-semibold text-emerald-700 hover:underline"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={deletingId === rev.id}
                              onClick={() => void handleDeleteReview(rev)}
                              className="inline-flex items-center gap-1 font-semibold text-rose-600 hover:underline disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
