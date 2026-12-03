import {
  ArrowRight,
  HeartHandshake,
  Scale,
  ShoppingBag,
  Star,
  Store,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { SupabaseConfigBanner } from '../components/common/SupabaseConfigBanner'
import { useAuth } from '../context/useAuth'
import { getDefaultRouteForRole } from '../lib/roleRoutes'

const STEPS = [
  {
    step: '01',
    title: 'Shops list surplus early',
    summary:
      'Local grocers track stock in Digital Hal-Khata and publish discounted deals or free donations before food expires.',
  },
  {
    step: '02',
    title: 'Buy by grams or budget (৳)',
    summary:
      'Pick exact weight in grams or enter how much BDT (৳) you want to spend—totals update live before pickup.',
  },
  {
    step: '03',
    title: 'Food banks & reviews build trust',
    summary:
      'Verified food banks collect safe surplus food, while customer and food bank ratings keep every shop accountable.',
  },
]

const PORTALS = [
  {
    title: 'For Customers',
    summary: 'Save money on fresh near-expiry groceries, choose exact grams or ৳ budget, and review shops.',
    cta: 'Browse Marketplace',
    to: '/marketplace',
    icon: ShoppingBag,
  },
  {
    title: 'For Shopkeepers',
    summary: 'Manage stock batches, track daily sales in Hal-Khata, and turn near-expiry stock into revenue.',
    cta: 'Open Shop Workspace',
    to: '/shop',
    icon: Store,
  },
  {
    title: 'For Food Banks',
    summary: 'Verify your organization to claim safe surplus food offers with clear pickup windows.',
    cta: 'Redistribution Portal',
    to: '/redistribution',
    icon: HeartHandshake,
  },
]

/**
 * Clean, minimal landing page focused on clarity and quick role navigation.
 */
export function HomePage() {
  const { user, profile } = useAuth()

  return (
    <div className="space-y-10">
      <SupabaseConfigBanner />

      {/* Hero */}
      <section className="rounded-3xl border border-emerald-200/80 bg-white p-6 shadow-xs sm:p-10">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            FreshLoop · Bangladesh
          </span>

          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Fresh groceries for less. Zero good food wasted.
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600">
            Connect with local grocery shops for live near-expiry discounts—buy by exact weight in
            grams or set your own BDT (৳) budget, or help route surplus food to verified food banks.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {user && profile ? (
              <Link
                to={getDefaultRouteForRole(profile.role)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
              >
                Go to {profile.role === 'shopkeeper' ? 'My Shop' : profile.role === 'food_bank' ? 'Redistribution' : profile.role === 'admin' ? 'Admin Console' : 'Marketplace'}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link
                to="/auth"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
              >
                Sign In or Create Account
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}

            <Link
              to="/marketplace"
              className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Browse Discount Market
            </Link>

            <Link
              to="/reviews"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
              Trust &amp; Reviews
            </Link>
          </div>
        </div>

        <div className="mt-8 grid gap-3 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <div className="flex items-center gap-2.5 text-sm text-slate-700">
            <Scale className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>Flexible ordering by weight (g) or budget (৳)</span>
          </div>
          <div className="flex items-center gap-2.5 text-sm text-slate-700">
            <HeartHandshake className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>Verified food banks &amp; strict expiry safety lock</span>
          </div>
          <div className="flex items-center gap-2.5 text-sm text-slate-700">
            <Star className="h-4 w-4 shrink-0 text-amber-500" />
            <span>Transparent ratings from real shoppers &amp; food banks</span>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 sm:text-xl">How FreshLoop Works</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
            >
              <span className="inline-block rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                Step {item.step}
              </span>
              <h3 className="mt-3 text-base font-bold text-slate-900">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.summary}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Portals */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 sm:text-xl">Choose Your Workspace</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {PORTALS.map((portal) => {
            const Icon = portal.icon
            return (
              <Link
                key={portal.title}
                to={portal.to}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition-all hover:border-emerald-300 hover:shadow-sm"
              >
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-3.5 text-base font-bold text-slate-900 group-hover:text-emerald-700">
                    {portal.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{portal.summary}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  {portal.cta}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            )
          })}
        </div>
      </section>
    </div>
  )
}
