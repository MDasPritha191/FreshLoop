import {
  BarChart3,
  Clock,
  HeartHandshake,
  ShieldCheck,
  ShoppingBag,
  Store,
  Users,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { Link } from 'react-router-dom'
import { SupabaseConfigBanner } from '../components/common/SupabaseConfigBanner'
import { useAuth } from '../context/useAuth'
import { getDefaultRouteForRole } from '../lib/roleRoutes'

interface ModuleCard {
  title: string
  badge: string
  description: string
  to: string
  icon: ComponentType<{ className?: string }>
}

const MODULES: ModuleCard[] = [
  {
    title: 'Digital Hal-Khata',
    badge: 'Module 1',
    description:
      'Shop-owned, batch-level inventory with pack sizes, locked expiry dates, FEFO sales, and live cash/bKash/Nagad/Due ledgers.',
    to: '/shop',
    icon: Store,
  },
  {
    title: 'Expiry & AI Risk Radar',
    badge: 'Module 2',
    description:
      '14-day sales velocity predictions paired with configurable warning thresholds and hard safety locks on expired items.',
    to: '/shop',
    icon: Clock,
  },
  {
    title: 'Smart Discount Marketplace',
    badge: 'Module 3',
    description:
      'Shopkeepers publish near-expiry discounts in BDT (৳); customers reserve stock atomically and pay on shop pickup.',
    to: '/marketplace',
    icon: ShoppingBag,
  },
  {
    title: 'Food Redistribution Network',
    badge: 'Module 4',
    description:
      'Admin-verified food banks browse surplus offers on dedicated pages, request partial or full pickups, and confirm collections.',
    to: '/redistribution',
    icon: HeartHandshake,
  },
  {
    title: 'Honest Impact Analytics',
    badge: 'Module 5',
    description:
      'Strictly separates verified pickups and donations from clearly labeled weight estimates—zero fabricated environmental claims.',
    to: '/shop',
    icon: BarChart3,
  },
  {
    title: 'Admin Governance',
    badge: 'Trust & Safety',
    description:
      'Manual verification for food banks, shop moderation controls, and platform-wide SDG 12.3 & SDG 2.1 impact oversight.',
    to: '/admin',
    icon: ShieldCheck,
  },
]

const ROLES = [
  {
    role: 'Grocery Shopkeeper',
    summary: 'Digitizes Hal-Khata batches, gets velocity risk alerts, recovers revenue via markdowns, and donates surplus.',
  },
  {
    role: 'Budget-Conscious Customer',
    summary: 'Discovers honest local BDT (৳) discounts on valid near-expiry groceries and reserves stock for pickup.',
  },
  {
    role: 'Verified Food Bank',
    summary: 'Undergoes manual admin approval before requesting and collecting surplus batches for communities.',
  },
  {
    role: 'Platform Admin',
    summary: 'Verifies food banks, moderates shops, and tracks real platform-wide SDG waste-prevention metrics.',
  },
]

/**
 * Landing overview page for FreshLoop (Aethermind 2026).
 */
export function HomePage() {
  const { user, profile } = useAuth()

  return (
    <div className="space-y-10">
      <SupabaseConfigBanner />

      <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs sm:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            Aethermind 2026 · Bangladesh
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
            SDG 12.3 Waste Reduction &amp; SDG 2.1 Zero Hunger
          </span>
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Turning near-expiry grocery stock into affordable meals and verified food donations.
        </h1>
        <p className="mt-3 max-w-2xl text-base text-slate-600">
          FreshLoop connects neighborhood grocery shops, budget-conscious shoppers, and
          admin-verified food banks through one shared, batch-accurate PostgreSQL inventory system.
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
          <Link
            to="/redistribution"
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            Food Redistribution
          </Link>
        </div>
      </section>

      {/* 4-Role Ecosystem */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-emerald-700" />
          <h2 className="text-xl font-semibold text-slate-900">Four-Role Ecosystem</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ROLES.map((item) => (
            <div
              key={item.role}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <h3 className="text-sm font-bold text-slate-900">{item.role}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.summary}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Core Modules */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">5 Core Modules &amp; Governance</h2>
          <p className="text-sm text-slate-600">
            Powered by Supabase PostgreSQL, Row Level Security, and atomic two-step stock
            reservations—zero hardcoded metrics or mock workflows.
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
                    {mod.badge}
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
