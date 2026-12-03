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
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { ListRowsSkeleton } from '../../components/ui/LoadingSkeleton'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useAuth } from '../../context/useAuth'
import { useToast } from '../../context/useToast'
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

function StarRow({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`h-3.5 w-3.5 ${
            value <= Math.round(rating)
              ? 'fill-[#F59E0B] text-[#F59E0B]'
              : 'fill-[#F8F9FC] text-[#E5E7EB]'
          }`}
        />
      ))}
    </span>
  )
}

type DirectoryFilter = 'all' | 'shop' | 'food_bank'

/**
 * Community Trust & Reviews hub styled in Warm Coral & Off-White.
 * Preserves role rules: Customers rate Stores & Organizations; Verified Organizations rate Stores only.
 */
export function ReviewsSection() {
  const { user, profile, foodBank } = useAuth()
  const { showToast } = useToast()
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
  const [confirmDeleteReview, setConfirmDeleteReview] = useState<Review | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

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

    document.getElementById('review-composer')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user || !canWriteReviews || !effectiveTargetId) return

    setFormError(null)
    const trimmed = comment.trim()
    if (trimmed.length < 3) {
      setFormError('Please write a brief review of at least 3 characters.')
      return
    }

    if (isVerifiedFoodBank && effectiveTargetType !== 'shop') {
      setFormError('Organizations can only rate and review stores.')
      return
    }

    const targetMeta = availableTargets.find((t) => t.id === effectiveTargetId)

    setSubmitting(true)
    try {
      if (existingUserReview) {
        const { error } = await supabase
          .from('reviews')
          .update({ rating, comment: trimmed })
          .eq('id', existingUserReview.id)

        if (error) {
          setFormError(error.message)
          return
        }
        showToast({
          title: 'Changes saved',
          description: `Updated your review for ${targetMeta?.name ?? 'partner'}.`,
          variant: 'coral',
        })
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
        showToast({
          title: 'Review submitted',
          description: `Your rating for ${targetMeta?.name ?? 'partner'} is now live.`,
          variant: 'coral',
        })
        setComment('')
      }

      await refreshReviews()
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!supabase || !user || !confirmDeleteReview) return
    setDeleting(true)
    const { error } = await supabase.from('reviews').delete().eq('id', confirmDeleteReview.id)
    setDeleting(false)
    const targetName = confirmDeleteReview.target_name
    setConfirmDeleteReview(null)

    if (error) {
      setFormError(error.message)
      return
    }
    showToast({ title: 'Review removed', description: `Removed review for ${targetName}.` })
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
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FDECE7] text-[#E85040]">
            <Star className="h-6 w-6 fill-[#F59E0B] text-[#F59E0B]" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-[#1C2434] sm:text-2xl">
              Community Trust &amp; Reviews
            </h1>
            <p className="text-xs text-[#687181] sm:text-sm">
              Honest store and organization ratings verified across FreshLoop.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <StatusBadge icon={ShieldCheck} label="Customers rate Stores & Organizations" tone="peach" />
          <StatusBadge icon={HeartHandshake} label="Organizations rate Stores" tone="neutral" />
        </div>
      </div>

      {snapshot.error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {snapshot.error}
        </div>
      )}

      {formError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {formError}
        </div>
      )}

      {/* Review Composer */}
      <div
        id="review-composer"
        className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6"
      >
        {!user ? (
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-[#1C2434]">Want to leave a rating?</h2>
              <p className="text-xs text-[#687181] sm:text-sm">
                Sign in with a Customer or Verified Organization account to submit a review.
              </p>
            </div>
            <Link
              to="/auth"
              className="shrink-0 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-[#C63D30]"
            >
              Sign In to Review
            </Link>
          </div>
        ) : !canWriteReviews ? (
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-[#1C2434]">
                {profile?.role === 'food_bank'
                  ? 'Verification Required to Post Reviews'
                  : 'Read-Only Trust View'}
              </h2>
              <p className="text-xs text-[#687181] sm:text-sm">
                {profile?.role === 'food_bank'
                  ? 'Your organization must be verified by an admin before reviewing stores.'
                  : 'View customer and partner ratings across FreshLoop here.'}
              </p>
            </div>
            {profile?.role === 'food_bank' && (
              <Link
                to="/redistribution"
                className="shrink-0 rounded-[10px] border border-[#E85040]/30 bg-[#FDECE7] px-4 py-2 text-xs font-semibold text-[#C63D30]"
              >
                Check Verification Status
              </Link>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmitReview} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="h-5 w-5 text-[#E85040]" />
                <h2 className="text-base font-bold text-[#1C2434]">
                  {existingUserReview ? 'Edit Your Review' : 'Write a Review'}
                </h2>
              </div>
              <StatusBadge
                label={
                  isVerifiedFoodBank
                    ? 'Verified Organization · Stores Only'
                    : 'Customer · Stores & Organizations'
                }
                tone="neutral"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {isCustomer ? (
                <div>
                  <label className="block text-xs font-medium text-[#1C2434]">
                    Who are you reviewing?
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTargetType('shop')
                        setTargetId('')
                      }}
                      className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[10px] border px-3 py-2 text-xs font-semibold ${
                        effectiveTargetType === 'shop'
                          ? 'border-[#E85040] bg-[#E85040] text-white'
                          : 'border-[#E5E7EB] bg-white text-[#1C2434]'
                      }`}
                    >
                      <Store className="h-3.5 w-3.5" />
                      Store
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetType('food_bank')
                        setTargetId('')
                      }}
                      className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[10px] border px-3 py-2 text-xs font-semibold ${
                        effectiveTargetType === 'food_bank'
                          ? 'border-[#E85040] bg-[#E85040] text-white'
                          : 'border-[#E5E7EB] bg-white text-[#1C2434]'
                      }`}
                    >
                      <HeartHandshake className="h-3.5 w-3.5" />
                      Organization
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-[#1C2434]">Review Target</label>
                  <div className="mt-1 flex min-h-[40px] items-center gap-2 rounded-[10px] border border-[#E5E7EB] bg-[#F8F9FC] px-3 py-2 text-xs font-semibold text-[#1C2434]">
                    <Store className="h-4 w-4 text-[#E85040]" />
                    Donor Store
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="reviewTargetSelect" className="block text-xs font-medium text-[#1C2434]">
                  Select {effectiveTargetType === 'shop' ? 'Store' : 'Organization'}
                </label>
                <select
                  id="reviewTargetSelect"
                  value={effectiveTargetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  disabled={availableTargets.length === 0}
                  className="mt-1 min-h-[40px] w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-2 text-sm focus:border-[#E85040] focus:outline-none"
                >
                  {availableTargets.length === 0 ? (
                    <option value="">No partners found</option>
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
              <span className="block text-xs font-medium text-[#1C2434]">Rating</span>
              <div className="mt-1.5 flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    className="rounded-lg p-1"
                    aria-label={`Rate ${value} star${value > 1 ? 's' : ''}`}
                  >
                    <Star
                      className={`h-7 w-7 ${
                        value <= rating
                          ? 'fill-[#F59E0B] text-[#F59E0B]'
                          : 'fill-[#F8F9FC] text-[#E5E7EB]'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-semibold text-[#1C2434]">{rating} / 5</span>
              </div>
            </div>

            <div>
              <label htmlFor="reviewComment" className="block text-xs font-medium text-[#1C2434]">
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
                placeholder="Share food freshness, weight accuracy, or pickup experience..."
                className="mt-1 w-full rounded-[10px] border border-[#E5E7EB] px-3 py-2 text-sm focus:border-[#E85040] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#687181]">
                {existingUserReview
                  ? 'You already reviewed this partner — saving updates your review.'
                  : 'One editable review per store or organization.'}
              </p>
              <button
                type="submit"
                disabled={submitting || !effectiveTargetId}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] bg-[#E85040] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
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
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#687181]" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search store, organization, or review text"
            className="h-11 w-full rounded-[10px] border border-[#E5E7EB] bg-white pr-3 pl-10 text-sm focus:border-[#E85040] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'shop', label: 'Stores' },
              { key: 'food_bank', label: 'Organizations' },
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
              className={`min-h-[40px] rounded-[10px] border px-3.5 py-2 text-xs font-semibold ${
                filterType === tab.key
                  ? 'border-[#E85040] bg-[#E85040] text-white'
                  : 'border-[#E5E7EB] bg-white text-[#1C2434] hover:bg-[#F8F9FC]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <ListRowsSkeleton count={4} />
      ) : (
        <>
          {user && (filteredShops.length > 0 || filteredFoodBanks.length > 0) && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#1C2434]">Partner Ratings</h2>
                {selectedEntityFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedEntityFilter('all')}
                    className="text-xs font-semibold text-[#E85040] hover:underline"
                  >
                    Show all reviews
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
                      className={`flex flex-col justify-between rounded-[14px] border bg-white p-4 ${
                        isFocused ? 'border-[#E85040] ring-1 ring-[#E85040]' : 'border-[#E5E7EB]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge icon={Store} label="Store" tone="peach" />
                          {summary ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1C2434]">
                              <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                              {summary.average.toFixed(1)} ({summary.count})
                            </span>
                          ) : (
                            <span className="text-xs text-[#687181]">No reviews yet</span>
                          )}
                        </div>
                        <Link
                          to={`/stores/${shop.id}`}
                          className="mt-2 block font-bold text-[#1C2434] hover:text-[#E85040]"
                        >
                          {shop.name}
                        </Link>
                        <p className="text-xs text-[#687181]">
                          {shop.area} · {shop.address}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedEntityFilter((prev) => (prev === shop.id ? 'all' : shop.id))
                          }
                          className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FC] px-2.5 py-1.5 text-xs font-semibold text-[#1C2434]"
                        >
                          {isFocused ? 'All Reviews' : 'Filter'}
                        </button>
                        {canWriteReviews && (
                          <button
                            type="button"
                            onClick={() => startReviewForTarget('shop', shop.id)}
                            className="rounded-lg bg-[#E85040] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#C63D30]"
                          >
                            Rate Store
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
                      className={`flex flex-col justify-between rounded-[14px] border bg-white p-4 ${
                        isFocused ? 'border-[#E85040] ring-1 ring-[#E85040]' : 'border-[#E5E7EB]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge icon={HeartHandshake} label="Organization" tone="neutral" />
                          {summary ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1C2434]">
                              <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                              {summary.average.toFixed(1)} ({summary.count})
                            </span>
                          ) : (
                            <span className="text-xs text-[#687181]">No reviews yet</span>
                          )}
                        </div>
                        <h3 className="mt-2 font-bold text-[#1C2434]">{fb.organization_name}</h3>
                        <p className="text-xs text-[#687181]">
                          {fb.area} · {fb.address}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedEntityFilter((prev) => (prev === fb.id ? 'all' : fb.id))
                          }
                          className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FC] px-2.5 py-1.5 text-xs font-semibold text-[#1C2434]"
                        >
                          {isFocused ? 'All Reviews' : 'Filter'}
                        </button>
                        {isCustomer && (
                          <button
                            type="button"
                            onClick={() => startReviewForTarget('food_bank', fb.id)}
                            className="rounded-lg bg-[#E85040] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#C63D30]"
                          >
                            Rate Org
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-base font-bold text-[#1C2434]">
              Verified Reviews ({filteredReviews.length})
            </h2>

            {filteredReviews.length === 0 ? (
              <EmptyState
                icon={Star}
                title="No reviews match this filter"
                description="Reviews submitted by customers and verified organizations appear here."
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {filteredReviews.map((rev) => {
                  const canEditOrDelete = Boolean(
                    user && (rev.reviewer_id === user.id || profile?.role === 'admin'),
                  )
                  return (
                    <div
                      key={rev.id}
                      className="flex flex-col justify-between rounded-[14px] border border-[#E5E7EB] bg-white p-5"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge
                              icon={rev.target_type === 'shop' ? Store : HeartHandshake}
                              label={rev.target_type === 'shop' ? 'Store' : 'Organization'}
                              tone={rev.target_type === 'shop' ? 'peach' : 'neutral'}
                            />
                            <span className="font-bold text-[#1C2434]">{rev.target_name}</span>
                          </div>
                          <StarRow rating={rev.rating} />
                        </div>

                        <p className="text-sm leading-relaxed text-[#687181]">{rev.comment}</p>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] pt-3 text-xs text-[#687181]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>By</span>
                          <strong className="text-[#1C2434]">{rev.reviewer_name}</strong>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#E85040]" />
                          <span>
                            {rev.reviewer_role === 'food_bank' ? 'Verified Organization' : 'Customer'}
                          </span>
                          <span>
                            ·{' '}
                            {new Date(rev.updated_at).toLocaleDateString('en-BD', {
                              dateStyle: 'medium',
                            })}
                          </span>
                        </div>

                        {canEditOrDelete && (
                          <div className="flex items-center gap-2.5">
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
                                className="font-semibold text-[#E85040] hover:underline"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteReview(rev)}
                              className="inline-flex items-center gap-1 font-semibold text-[#B91C1C] hover:underline"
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

      <ConfirmationDialog
        open={Boolean(confirmDeleteReview)}
        destructive
        busy={deleting}
        title="Remove review?"
        description={`Remove the review for ${confirmDeleteReview?.target_name ?? ''}? This cannot be undone.`}
        confirmLabel="Remove Review"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteReview(null)}
      />
    </div>
  )
}
