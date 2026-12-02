import {
  BarChart3,
  Clock,
  HeartHandshake,
  ShieldCheck,
  ShoppingBag,
  Store,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { Link } from 'react-router-dom'
import { getDefaultRouteForRole } from '../lib/roleRoutes'
import { SupabaseConfigBanner } from '../components/common/SupabaseConfigBanner'
import { useAuth } from '../context/useAuth'

interface ModuleCard {
  title: string
  stage: string
  description: string
  to: string
  icon: ComponentType<{ className?: string }>
}

const MODULES: ModuleCard[] = [
  {
    title: 'Digital Hal-Khata',
    stage: 'Stage 3',
    description:
      'Shop-owned, batch-level inventory tracking with purchase dates, expiry dates, physical vs. reserved stock, and sales.',
    to: '/shop',
    icon: Store,
  },
  {
    title: 'Expiry Monitoring',
    stage: 'Stage 4',
    description:
      'Configurable shop warning thresholds (2-day / 5-day defaults) with strict blocks preventing expired items from being listed.',
    to: '/shop',
    icon: Clock,
  },
  {
    title: 'Smart Discount Marketplace',
    stage: 'Stage 5',
    description:
      'Shopkeepers list eligible near-expiry items at BDT (৳) discounts; customers reserve stock and confirm pickup.',
    to: '/marketplace',
    icon: ShoppingBag,
  },
  {
    title: 'Food Redistribution',
    stage: 'Stage 6',
    description:
      'Admin-verified food banks request eligible surplus batches for community donation and confirm collection.',
    to: '/redistribution',
    icon: HeartHandshake,
  },
  {
    title: 'Admin Moderation',
    stage: 'Stage 2 & 6',
    description:
      'Manual food bank verification, shop reviews, and moderation reports to keep the platform trustworthy.',
    to: '/admin',
    icon: ShieldCheck,
  },
  {
    title: 'Impact Analytics',
    stage: 'Stage 7',
    description:
      'Clearly separates verified completed sales and donations from transparently labeled waste-prevention estimates.',
    to: '/shop',
    icon: BarChart3,
  },
]

/**
 * Landing overview page for FreshLoop.
 */
export function HomePage() {
  const { user, profile } = useAuth()

  return (
    <div className="space-y-10">
      <SupabaseConfigBanner />

      <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs sm:p-10">
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          Stage 2 Active · Supabase Auth &amp; Role Verification
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Connecting Bangladesh&apos;s grocery shops, budget shoppers, and verified food banks.
        </h1>
        <p className="mt-3 max-w-2xl text-base text-slate-600">
          FreshLoop helps local grocers track batch expiry digitally, sell near-expiry stock at
          honest discounts, and donate eligible surplus to verified food banks before it goes to
          waste.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          {user && profile ? (
            <Link
              to={getDefaultRouteForRole(profile.role)}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              Open My {profile.role.replace('_', ' ')} Dashboard
            </Link>
          ) : (
            <Link
              to="/auth"
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              Sign In or Create Account
            </Link>
          )}
          <Link
            to="/marketplace"
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            Explore Discount Market
          </Link>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Platform Modules</h2>
          <p className="text-sm text-slate-600">
            Stage 2 connects real Supabase Auth, Shop registration, Food Bank verification, and
            Admin moderation.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((mod) => {
            const Icon = mod.icon
            return (
              <Link
                key={mod.title}
                to={mod.to}
                className="group rounded-2xl border border-slate-200 bg-white p-5 transition-all hover:border-emerald-300 hover:shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {mod.stage}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-semibold text-slate-900">{mod.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{mod.description}</p>
              </Link>
            )
          })}
        </div>
      </section>
    </div>
  )
}
