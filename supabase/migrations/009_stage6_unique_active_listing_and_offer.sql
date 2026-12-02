-- ============================================================================
-- FreshLoop Stage 6 Patch Migration: Enforce One Active Listing / Open Offer Per Batch
-- Safely closes any existing duplicate active/open rows from earlier testing,
-- then creates partial unique indexes so one item/batch appears at most once.
-- Run inside Supabase Dashboard -> SQL Editor -> New query.
-- ============================================================================

-- 1. Safely close duplicate active/paused discount_listings on the same batch (keep most recent)
WITH ranked_listings AS (
  SELECT
    id,
    ROW_NUMBER() OVER (PARTITION BY batch_id ORDER BY created_at DESC, id DESC) AS rn
  FROM public.discount_listings
  WHERE status IN ('active', 'paused')
)
UPDATE public.discount_listings dl
SET status = 'cancelled'
FROM ranked_listings rl
WHERE dl.id = rl.id
  AND rl.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_discount_per_batch
  ON public.discount_listings (batch_id)
  WHERE status IN ('active', 'paused');

-- 2. Safely close duplicate open donation_offers on the same batch (keep most recent)
WITH ranked_offers AS (
  SELECT
    id,
    ROW_NUMBER() OVER (PARTITION BY batch_id ORDER BY created_at DESC, id DESC) AS rn
  FROM public.donation_offers
  WHERE status = 'open'
)
UPDATE public.donation_offers dof
SET status = 'closed'
FROM ranked_offers ro
WHERE dof.id = ro.id
  AND ro.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_open_donation_per_batch
  ON public.donation_offers (batch_id)
  WHERE status = 'open';

-- 3. Safely cancel duplicate queued batch_risk_actions on the same (batch_id, action_type)
WITH ranked_risk AS (
  SELECT
    id,
    ROW_NUMBER() OVER (PARTITION BY batch_id, action_type ORDER BY created_at DESC, id DESC) AS rn
  FROM public.batch_risk_actions
  WHERE status = 'queued'
)
UPDATE public.batch_risk_actions bra
SET status = 'cancelled'
FROM ranked_risk rr
WHERE bra.id = rr.id
  AND rr.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_queued_risk_action_per_batch_type
  ON public.batch_risk_actions (batch_id, action_type)
  WHERE status = 'queued';

NOTIFY pgrst, 'reload schema';
