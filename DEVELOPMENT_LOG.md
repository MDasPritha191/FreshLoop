# FreshLoop — Development Log

**Project:** FreshLoop (Aethermind 2026)  
**Stack:** React, TypeScript, Vite, Tailwind CSS, Supabase PostgreSQL, Supabase Auth, GitHub

---

## Current Status
- **Completed Stages:**
  - Stage 1 — Workspace & App Foundation (Verified & Pushed)
  - Stage 2 — Supabase Setup, Auth & Core Organization Tables (Verified across all 4 roles)
  - Stage 3 — Module 1: Digital Hal-Khata (`002_stage3_digital_halkhata.sql`, `003_stage3_pack_sizes_and_batch_edits.sql`, and Digital Hal-Khata workspace tested and verified in Supabase and the browser)
- **Active Stage:** Stage 4 — Module 2: Expiry Monitoring & AI Risk Prediction (Up Next)
- **Next Stage:** Stage 5 — Module 3: Smart Discount Marketplace

---

## Completed Features

### Stage 0 — Architecture & Planning
- Reviewed requirements for Bangladesh-focused food waste prevention and redistribution.
- Finalized shop-owned inventory (`shops` + `shop_members`), manual food bank verification, configurable expiry thresholds with expired-stock lockouts, two-step stock accounting, honest impact analytics, and `admin` moderation role.

### Stage 1 — Workspace & App Foundation
- Verified local toolchain (`Node.js`, `npm`, `Git`), scaffolded Vite + React + TypeScript + Tailwind CSS, built starter shell, verified `npm run build` & `npm run lint`, and pushed initial checkpoint to GitHub.

### Stage 2 — Supabase Auth & Organization Tables (Tested & Verified)
- Installed `@supabase/supabase-js` and configured git-ignored `.env.local`.
- Created [supabase/migrations/001_stage2_auth_orgs.sql](supabase/migrations/001_stage2_auth_orgs.sql) with `profiles`, `shops`, `shop_members`, `food_banks`, security triggers, least-privilege `GRANT`s, and Row Level Security.
- Verified live in browser across all 4 roles (Admin, Shopkeeper, Food Bank, Customer).

### Stage 3 — Module 1: Digital Hal-Khata (Tested & Verified)
- Executed [supabase/migrations/002_stage3_digital_halkhata.sql](supabase/migrations/002_stage3_digital_halkhata.sql) and [supabase/migrations/003_stage3_pack_sizes_and_batch_edits.sql](supabase/migrations/003_stage3_pack_sizes_and_batch_edits.sql) in Supabase:
  - `categories` seeded with 7 Bangladesh grocery categories.
  - `products` scoped to `shop_id` with `package_size`, `package_unit`, stored count `unit`, default selling price (`৳`), and low-stock threshold.
  - `inventory_batches` with auto-generated `B-YYYYMMDD-XXX` batch codes, `physical_quantity`, `reserved_quantity`, generated `available_quantity`, purchase/expiry dates, and permanently locked `expiry_date` on updates.
  - `sales_transactions` ledger table + `record_halkhata_sale` atomic PostgreSQL RPC (FEFO selection, `FOR UPDATE` row lock, expired-batch rejection).
- Built and verified mobile-first Digital Hal-Khata UI (`src/features/halkhata/`):
  - Interactive `LedgerSummaryCards` + `SummaryDetailDrawer` (click Today's Sales, Today's Entries, Available Stock Value, or Expiring Soon for live item/unit/BDT/payment breakdowns).
  - `ProductsAndBatchesPanel`, `ProductEditInlineForm`, and `BatchEditInlineForm`.
  - `QuickSalePanel` (FEFO recommendation, stored unit badges, `g`/`kg` and `ml`/`liter` conversion, payment selector) and `RecentSalesLedger`.

---

## Known Errors & Resolutions
- Sandbox network restriction required installing npm packages with network access enabled (`BypassSandbox`).
- Supabase `onAuthStateChange` profile query race and hidden missing-profile errors fixed in `AuthContext.tsx` & `AuthPage.tsx`.
- Fixed PostgreSQL `permission denied for table profiles` via explicit `GRANT` statements.
- Fixed PostgREST schema cache error (`Could not find the 'package_size' column`) by adding `NOTIFY pgrst, 'reload schema';` to `003_stage3_pack_sizes_and_batch_edits.sql`.

---

## Next Steps
1. Build **Stage 4 — Module 2: Expiry Monitoring & AI Risk Prediction** (`004_stage4_expiry_risk.sql`, `riskPredictionEngine.ts`, and `ExpiryRiskRadarPanel`).
2. Run `004_stage4_expiry_risk.sql` in Supabase SQL Editor and verify Stage 4 in the browser.
