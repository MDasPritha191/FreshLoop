import {
  Check,
  CheckCircle2,
  Clock,
  HeartHandshake,
  Loader2,
  MapPin,
  Search,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'
import type {
  Category,
  DonationClaim,
  DonationClaimStatus,
  DonationOffer,
  FoodBank,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import { formatBdt, formatProductSpec, getDaysUntilExpiry } from '../halkhata/halkhataUtils'
import { FoodBankOnboarding } from '../redistribution/FoodBankOnboarding'

interface OpenDonationOfferRow extends DonationOffer {
  product: Pick<
    Product,
    'id' | 'name' | 'unit' | 'package_size' | 'package_unit' | 'category_id'
  > | null
  batch: Pick<InventoryBatch, 'id' | 'batch_code' | 'available_quantity' | 'expiry_date' | 'status'> | null
  shop: Pick<Shop, 'id' | 'name' | 'area' | 'address' | 'phone' | 'status'> | null
}

interface FoodBankClaimRow extends DonationClaim {
  offer:
    | (Pick<DonationOffer, 'id' | 'pickup_instructions' | 'collection_deadline' | 'product_id'> & {
        product: Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'> | null
      })
    | null
  shop: Pick<Shop, 'id' | 'name' | 'area' | 'address' | 'phone'> | null
  batch: Pick<InventoryBatch, 'id' | 'batch_code' | 'expiry_date'> | null
}

interface FoodBankSnapshot {
  categories: Category[]
  offers: OpenDonationOfferRow[]
  claims: FoodBankClaimRow[]
  fetchedAtMs: number
  error: string | null
}

function unwrapOne<T>(val: T | T[] | null): T | null {
  if (!val) return null
  return Array.isArray(val) ? (val[0] ?? null) : val
}

async function loadFoodBankSnapshot(foodBankId: string): Promise<FoodBankSnapshot> {
  const client = supabase
  if (!client) {
    return { categories: [], offers: [], claims: [], fetchedAtMs: Date.now(), error: null }
  }

  const [catRes, offerRes, claimRes] = await Promise.all([
    client.from('categories').select('*').order('name', { ascending: true }),
    client
      .from('donation_offers')
      .select(
        '*, product:products(id, name, unit, package_size, package_unit, category_id), batch:inventory_batches(id, batch_code, available_quantity, expiry_date, status), shop:shops(id, name, area, address, phone, status)',
      )
      .eq('status', 'open')
      .order('created_at', { ascending: false }),
    client
      .from('donation_claims')
      .select(
        '*, offer:donation_offers(id, pickup_instructions, collection_deadline, product_id, product:products(id, name, unit, package_size, package_unit)), shop:shops(id, name, area, address, phone), batch:inventory_batches(id, batch_code, expiry_date)',
      )
      .eq('food_bank_id', foodBankId)
      .order('created_at', { ascending: false }),
  ])

  const rawOffers = (offerRes.data ?? []) as Array<
    DonationOffer & {
      product: OpenDonationOfferRow['product'] | OpenDonationOfferRow['product'][]
      batch: OpenDonationOfferRow['batch'] | OpenDonationOfferRow['batch'][]
      shop: OpenDonationOfferRow['shop'] | OpenDonationOfferRow['shop'][]
    }
  >

  const offers: OpenDonationOfferRow[] = rawOffers.map((row) => ({
    ...row,
    product: unwrapOne(row.product),
    batch: unwrapOne(row.batch),
    shop: unwrapOne(row.shop),
  }))

  const rawClaims = (claimRes.data ?? []) as Array<
    DonationClaim & {
      offer:
        | (Pick<DonationOffer, 'id' | 'pickup_instructions' | 'collection_deadline' | 'product_id'> & {
            product:
              | Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'>
              | Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'>[]
              | null
          })
        | null
      shop: FoodBankClaimRow['shop'] | FoodBankClaimRow['shop'][]
      batch: FoodBankClaimRow['batch'] | FoodBankClaimRow['batch'][]
    }
  >

  const claims: FoodBankClaimRow[] = rawClaims.map((c) => {
    const unwrappedOffer = unwrapOne(c.offer)
    return {
      ...c,
      offer: unwrappedOffer
        ? { ...unwrappedOffer, product: unwrapOne(unwrappedOffer.product) }
        : null,
      shop: unwrapOne(c.shop),
      batch: unwrapOne(c.batch),
    }
  })

  const error = catRes.error?.message ?? offerRes.error?.message ?? claimRes.error?.message ?? null

  return {
    categories: (catRes.data as Category[] | null) ?? [],
    offers,
    claims,
    fetchedAtMs: Date.now(),
    error,
  }
}

const CLAIM_LABELS: Record<DonationClaimStatus, string> = {
  pending_approval: 'Pending Shop Approval',
  approved_reserved: 'Approved — Ready for Collection',
  collected: 'Collected',
  rejected: 'Rejected by Shop',
  cancelled: 'Cancelled',
}

const CLAIM_STYLES: Record<DonationClaimStatus, string> = {
  pending_approval: 'bg-amber-100 text-amber-900',
  approved_reserved: 'bg-sky-100 text-sky-900',
  collected: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-100 text-rose-800',
  cancelled: 'bg-slate-100 text-slate-600',
}

function VerifiedFoodBankWorkspace({ foodBank }: { foodBank: FoodBank }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') === 'claims' ? 'claims' : 'feed'

  const [categories, setCategories] = useState<Category[]>([])
  const [offers, setOffers] = useState<OpenDonationOfferRow[]>([])
  const [claims, setClaims] = useState<FoodBankClaimRow[]>([])
  const [snapshotNowMs, setSnapshotNowMs] = useState<number>(0)
  const [loadedForBankId, setLoadedForBankId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [selectedCategoryId, setSelectedCategoryId] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null)
  const [collectedQtyInputs, setCollectedQtyInputs] = useState<Record<string, string>>({})
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const applySnapshot = useCallback((fbId: string, snap: FoodBankSnapshot) => {
    setCategories(snap.categories)
    setOffers(snap.offers)
    setClaims(snap.claims)
    setSnapshotNowMs(snap.fetchedAtMs)
    setLoadError(snap.error)
    setLoadedForBankId(fbId)
  }, [])

  const refreshPortal = useCallback(async () => {
    const snap = await loadFoodBankSnapshot(foodBank.id)
    applySnapshot(foodBank.id, snap)
  }, [applySnapshot, foodBank.id])

  useEffect(() => {
    if (!supabase) return
    let active = true
    void loadFoodBankSnapshot(foodBank.id).then((snap) => {
      if (!active) return
      applySnapshot(foodBank.id, snap)
    })
    return () => {
      active = false
    }
  }, [applySnapshot, foodBank.id])

  const loading = loadedForBankId !== foodBank.id
  const categoryMap = new Map(categories.map((c) => [c.id, c]))

  const liveSurplusOffers = offers.filter((offer) => {
    if (!offer.product || !offer.batch || !offer.shop) return false
    if (offer.shop.status !== 'active') return false
    if (offer.batch.status !== 'active') return false
    if (getDaysUntilExpiry(offer.batch.expiry_date) < 0) return false
    if (new Date(offer.collection_deadline).getTime() <= snapshotNowMs) return false
    const remaining = Math.min(
      Number(offer.batch.available_quantity),
      Math.max(Number(offer.offered_quantity) - Number(offer.claimed_quantity), 0),
    )
    if (remaining <= 0) return false

    const matchesCat =
      selectedCategoryId === 'all' || offer.product.category_id === selectedCategoryId
    const q = searchTerm.trim().toLowerCase()
    const matchesSearch =
      q === '' ||
      offer.product.name.toLowerCase().includes(q) ||
      offer.shop.name.toLowerCase().includes(q) ||
      offer.shop.area.toLowerCase().includes(q)
    return matchesCat && matchesSearch
  })

  const handleConfirmCollected = async (claim: FoodBankClaimRow) => {
    if (!supabase) return
    const rawQty = collectedQtyInputs[claim.id] ?? String(claim.quantity)
    const collectedQty = Number(rawQty)
    if (!Number.isFinite(collectedQty) || collectedQty <= 0 || collectedQty > Number(claim.quantity)) {
      setActionError(
        `Collected quantity must be greater than 0 and at most ${Number(claim.quantity)}.`,
      )
      return
    }

    setBusyClaimId(claim.id)
    setActionError(null)
    setActionSuccess(null)
    const { error } = await supabase.rpc('confirm_donation_collection', {
      p_claim_id: claim.id,
      p_collected_quantity: collectedQty,
    })
    setBusyClaimId(null)
    if (error) {
      setActionError(error.message)
      return
    }
    const uncollected = Number(claim.quantity) - collectedQty
    setActionSuccess(
      uncollected > 0
        ? `Marked ${collectedQty} unit(s) collected for ${claim.claim_code}! The unused ${uncollected} unit(s) remain open for donation.`
        : `Marked ${claim.claim_code} as Collected! Thank you for rescuing this food.`,
    )
    await refreshPortal()
  }

  const handleCancelClaim = async (claim: FoodBankClaimRow) => {
    if (!supabase) return
    setBusyClaimId(claim.id)
    setActionError(null)
    setActionSuccess(null)
    const { error } = await supabase.rpc('cancel_donation_claim', {
      p_claim_id: claim.id,
    })
    setBusyClaimId(null)
    if (error) {
      setActionError(error.message)
      return
    }
    setActionSuccess(`Cancelled ${claim.claim_code}.`)
    await refreshPortal()
  }

  const readyToCollectCount = claims.filter((c) => c.status === 'approved_reserved').length

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
                {foodBank.organization_name}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Verified Food Bank
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">
              {foodBank.area} · {foodBank.address} · Contact: {foodBank.contact_person} (
              {foodBank.phone})
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className={`rounded-xl border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                activeTab === 'feed'
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Available Surplus ({liveSurplusOffers.length})
            </button>
            <button
              type="button"
              onClick={() => setSearchParams({ tab: 'claims' })}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                activeTab === 'claims'
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              My Requests ({claims.length})
              {readyToCollectCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                    activeTab === 'claims'
                      ? 'bg-white text-emerald-700'
                      : 'bg-sky-100 text-sky-900'
                  }`}
                >
                  {readyToCollectCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {loadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {loadError}
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[25vh] items-center justify-center text-sm text-slate-600">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
          Loading surplus food offers...
        </div>
      ) : activeTab === 'feed' ? (
        <div className="space-y-5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search surplus item, shop name, or neighborhood..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm"
            />
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                selectedCategoryId === 'all'
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                  selectedCategoryId === cat.id
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Surplus Feed */}
          {liveSurplusOffers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="font-semibold text-slate-900">No open surplus donation offers right now</p>
              <p className="mt-1 text-sm text-slate-500">
                Shopkeepers can post eligible non-expired surplus from their Shop Hal-Khata → Food
                Bank Donations tab.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {liveSurplusOffers.map((offer) => {
                if (!offer.product || !offer.batch || !offer.shop) return null
                const category = categoryMap.get(offer.product.category_id)
                const daysLeft = getDaysUntilExpiry(offer.batch.expiry_date)
                const remaining = Math.min(
                  Number(offer.batch.available_quantity),
                  Math.max(Number(offer.offered_quantity) - Number(offer.claimed_quantity), 0),
                )

                return (
                  <div
                    key={offer.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all hover:border-emerald-300"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                          {category?.name ?? 'Grocery'}
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                          {remaining} {offer.product.unit} open for donation
                        </span>
                      </div>

                      <Link
                        to={`/redistribution/offer/${offer.id}`}
                        className="mt-3 block text-base font-bold text-slate-900 hover:text-emerald-700"
                      >
                        {offer.product.name}
                      </Link>
                      <p className="text-xs font-medium text-emerald-700">
                        {formatProductSpec(offer.product)} · {remaining} of{' '}
                        {Number(offer.offered_quantity)} {offer.product.unit} remaining · Est. Value{' '}
                        {formatBdt(Number(offer.estimated_retail_value))}
                      </p>

                      <div className="mt-3 space-y-1 text-xs text-slate-600">
                        <p className="flex items-start gap-1.5">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span>
                            <strong>{offer.shop.name}</strong> · {offer.shop.area} ({offer.shop.address})
                          </span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>
                            {daysLeft === 0
                              ? 'Best before today'
                              : `Expiry reminder: ${daysLeft}d left (${offer.batch.expiry_date})`}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Collect by:{' '}
                          {new Date(offer.collection_deadline).toLocaleString('en-BD', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </p>
                      </div>
                    </div>

                    <Link
                      to={`/redistribution/offer/${offer.id}`}
                      className="mt-4 block w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      View &amp; Request Donation
                    </Link>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : (
        /* My Requests & Collections */
        <div className="space-y-3">
          {claims.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="font-semibold text-slate-900">No donation requests yet</p>
              <p className="mt-1 text-sm text-slate-500">
                Browse Available Surplus to submit your first pickup request.
              </p>
            </div>
          ) : (
            claims.map((claim) => {
              const prod = claim.offer?.product ?? null
              return (
                <div
                  key={claim.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-900">
                        {claim.claim_code}
                      </span>
                      <span className="text-base font-bold text-slate-900">
                        {prod?.name ?? 'Surplus Item'}
                      </span>
                      {prod && (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          {formatProductSpec(prod)}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          CLAIM_STYLES[claim.status]
                        }`}
                      >
                        {CLAIM_LABELS[claim.status]}
                      </span>
                    </div>

                    <p className="text-sm text-slate-700">
                      Quantity:{' '}
                      <strong>
                        {Number(claim.quantity)} {prod?.unit ?? 'units'}
                      </strong>{' '}
                      {claim.batch ? `· Batch ${claim.batch.batch_code}` : ''}
                    </p>

                    {claim.shop && (
                      <p className="text-xs text-slate-600">
                        Shop: <strong>{claim.shop.name}</strong> ({claim.shop.area},{' '}
                        {claim.shop.address}) · {claim.shop.phone}
                      </p>
                    )}

                    {claim.offer?.pickup_instructions && (
                      <p className="text-xs text-slate-500">
                        Shop instructions: {claim.offer.pickup_instructions}
                      </p>
                    )}
                    {claim.pickup_window_note && (
                      <p className="text-xs text-slate-500">Your note: {claim.pickup_window_note}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {claim.status === 'approved_reserved' && (
                      <>
                        <label className="flex items-center gap-1 text-xs text-slate-600">
                          Collected Qty:
                          <input
                            type="number"
                            min="0.001"
                            max={Number(claim.quantity)}
                            step="0.001"
                            value={collectedQtyInputs[claim.id] ?? String(claim.quantity)}
                            onChange={(e) =>
                              setCollectedQtyInputs((prev) => ({
                                ...prev,
                                [claim.id]: e.target.value,
                              }))
                            }
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-900"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => void handleConfirmCollected(claim)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Confirm Collected
                        </button>
                      </>
                    )}
                    {(claim.status === 'pending_approval' ||
                      claim.status === 'approved_reserved') && (
                      <button
                        type="button"
                        disabled={busyClaimId === claim.id}
                        onClick={() => void handleCancelClaim(claim)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel Request
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Food Redistribution Portal:
 * - Food banks see onboarding, verification status gate, or full Verified Food Bank Portal.
 * - Other visitors/roles see participating verified food banks.
 */
export function FoodBankPortal() {
  const { user, profile, foodBank } = useAuth()
  const [verifiedBanks, setVerifiedBanks] = useState<FoodBank[]>([])
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null)

  useEffect(() => {
    const client = supabase
    if (!client || !user || profile?.role === 'food_bank') return

    let active = true
    void client
      .from('food_banks')
      .select('*')
      .eq('verification_status', 'verified')
      .order('organization_name', { ascending: true })
      .then(({ data }) => {
        if (!active) return
        setVerifiedBanks((data as FoodBank[] | null) ?? [])
        setLoadedForUserId(user.id)
      })

    return () => {
      active = false
    }
  }, [profile?.role, user])

  if (profile?.role === 'food_bank') {
    if (!foodBank) {
      return <FoodBankOnboarding />
    }

    if (foodBank.verification_status === 'verified') {
      return <VerifiedFoodBankWorkspace foodBank={foodBank} />
    }

    const isPending = foodBank.verification_status === 'pending'
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h1 className="text-2xl font-bold text-slate-900">{foodBank.organization_name}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {foodBank.area} · {foodBank.address}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Contact: {foodBank.contact_person} ({foodBank.phone})
            {foodBank.registration_number ? ` · Reg ID: ${foodBank.registration_number}` : ''}
          </p>

          <div
            className={`mt-5 rounded-xl border p-4 text-sm ${
              isPending
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {isPending ? (
                <Clock className="h-4 w-4" />
              ) : (
                <XCircle className="h-4 w-4" />
              )}
              {isPending ? 'Pending Admin Verification' : 'Verification Rejected'}
            </div>
            <p className="mt-1.5">
              {isPending
                ? 'An administrator must manually verify your organization before you can browse surplus offers or request donation pickups.'
                : foodBank.rejection_reason
                  ? `Admin note: ${foodBank.rejection_reason}`
                  : 'Your application was rejected by an administrator.'}
            </p>
          </div>

          <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
            <ShieldAlert className="h-4 w-4 text-slate-400" />
            <span>Donation claiming is locked until verified.</span>
          </div>
        </div>
      </div>
    )
  }

  const loadingBanks = Boolean(supabase && user && loadedForUserId !== user.id)

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <HeartHandshake className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Food Redistribution Network</h1>
            <p className="text-sm text-slate-600">
              Admin-verified food banks request eligible non-expired surplus batches directly from
              local shops.
            </p>
          </div>
        </div>
        {!user && (
          <Link
            to="/auth"
            className="mt-4 inline-flex rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Sign In or Register as a Food Bank
          </Link>
        )}
      </div>

      {user && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">Verified Food Banks</h2>
          {loadingBanks ? (
            <p className="mt-3 text-sm text-slate-500">Loading verified food banks...</p>
          ) : verifiedBanks.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No verified food banks yet. Admins can approve pending applications in the Admin
              panel.
            </p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {verifiedBanks.map((bank) => (
                <div
                  key={bank.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{bank.organization_name}</span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                      Verified
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">{bank.area}</p>
                  <p className="text-xs text-slate-500">
                    {bank.contact_person} · {bank.phone}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
