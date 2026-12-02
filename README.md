# FreshLoop — Smart Food Waste Prevention & Redistribution Platform

**Competition Project:** Aethermind 2026  
**Mission:** Supporting **SDG 12.3** (Food Waste Reduction) and **SDG 2.1** (Zero Hunger) across Bangladesh by connecting neighborhood grocery shopkeepers, budget-conscious shoppers, and admin-verified food banks.

---

## Core Modules

1. **Digital Hal-Khata (`src/features/halkhata/`):** Shop-owned, batch-level inventory tracking with pack/item measurements, auto-generated batch codes (`B-YYYYMMDD-XXX`), permanently locked expiry dates, FEFO (First-Expired, First-Out) counter sales, and BDT (`৳`) payment ledgers (`Cash`, `bKash`, `Nagad`, `Card`, `Customer Due`).
2. **Expiry Monitoring & AI Risk Radar (`src/features/expiry-risk/`):** Deterministic 14-day sales-velocity risk engine with configurable shop reminder thresholds, smart markdown suggestions, and a hard safety lock preventing expired batches from being sold, discounted, or donated.
3. **Smart Discount Marketplace (`src/features/marketplace/`):** Shopkeepers publish near-expiry deals in BDT (`৳`); customers browse, filter, reserve stock (`ORD-YYYYMMDD-XXX`), and pick up at the shop.
4. **Food Redistribution Network (`src/features/donations/`):** Manual admin verification gate for food banks (`pending` -> `verified` / `rejected`), dedicated offer request pages (`/redistribution/offer/:offerId`), partial approvals/collections, and two-step stock reservation/deduction.
5. **Honest Impact Analytics (`src/features/analytics/`):** Strictly separates **Verified Actuals** (completed pickups, verified collections, regular sales, logged expired write-offs) from **Estimated Waste Prevented (kg)** with transparent conversion methodology.

---

## 7 Core Engineering Principles

1. **Shop-Owned Inventory (`shops` + `shop_members`):** Stock belongs to a shop, not an individual login, enabling multi-staff access without schema rewrites.
2. **Manual Food Bank Verification:** Food banks start in `pending` state and cannot request donations until verified by an `admin`.
3. **Configurable Expiry Reminders + Hard Safety Lock:** Warning thresholds are operational reminders (not food-safety guarantees); expired batches (`expiry_date < CURRENT_DATE`) are blocked at both UI and PostgreSQL trigger/RPC levels.
4. **Two-Step Stock Accounting (`physical_quantity` vs. `reserved_quantity`):** Reservations and approved donations hold `reserved_quantity` safely; physical stock is deducted atomically only upon confirmed pickup/collection.
5. **Shared Batch Pool Consistency:** Discounts and donations share one `inventory_batches` storage pool with automatic sync and partial-unique constraints preventing duplicate active listings/offers per batch.
6. **Honest Impact Accounting:** Zero fabricated metrics or unsupported environmental claims—only confirmed completions count toward waste prevention.
7. **Row Level Security & Least Privilege:** Every table uses PostgreSQL RLS (`SECURITY DEFINER` helpers) and explicit `GRANT`s; `admin` cannot be selected on public signup, and secret keys are never exposed in client code.

---

## Tech Stack

* **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Lucide Icons
* **Backend & Database:** Supabase PostgreSQL, Supabase Auth, Row Level Security, PL/pgSQL RPCs
* **Hosting:** Vercel (SPA rewrites configured in `vercel.json`)

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your Supabase **Project URL** and **Publishable / Anon Key** (never the `service_role` key):
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```
3. **Run PostgreSQL migrations in Supabase SQL Editor (in order):**
   * `supabase/migrations/001_stage2_auth_orgs.sql`
   * `supabase/migrations/002_stage3_digital_halkhata.sql`
   * `supabase/migrations/003_stage3_pack_sizes_and_batch_edits.sql`
   * `supabase/migrations/004_stage4_expiry_risk.sql`
   * `supabase/migrations/005_stage5_discount_marketplace.sql`
   * `supabase/migrations/006_stage6_food_redistribution.sql`
   * `supabase/migrations/007_stage6_partial_donations_and_remaining.sql`
   * `supabase/migrations/008_stage6_shared_pool_sync.sql`
   * `supabase/migrations/009_stage6_unique_active_listing_and_offer.sql`
4. **Start local dev server:**
   ```bash
   npm run dev
   ```
5. **Build & lint check:**
   ```bash
   npm run build
   npm run lint
   ```
