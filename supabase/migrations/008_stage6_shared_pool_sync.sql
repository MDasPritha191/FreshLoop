-- ============================================================================
-- FreshLoop Stage 6 Patch Migration: Shared Batch Pool Auto-Sync
-- Keeps sibling discount_listings & donation_offers synchronized when a shared
-- inventory_batch becomes depleted (physical_quantity = 0) or expired.
-- Run inside Supabase Dashboard -> SQL Editor -> New query.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_batch_listings_and_offers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.expiry_date < CURRENT_DATE OR NEW.status = 'expired' THEN
    UPDATE public.discount_listings
    SET status = 'expired'
    WHERE batch_id = NEW.id
      AND status IN ('active', 'paused', 'sold_out');

    UPDATE public.donation_offers
    SET status = 'expired'
    WHERE batch_id = NEW.id
      AND status IN ('open', 'fully_claimed');

    UPDATE public.batch_risk_actions
    SET status = 'cancelled'
    WHERE batch_id = NEW.id
      AND status = 'queued'
      AND action_type IN ('markdown_queued', 'donation_queued');

  ELSIF NEW.physical_quantity <= 0 OR NEW.status = 'depleted' THEN
    UPDATE public.discount_listings
    SET status = 'sold_out'
    WHERE batch_id = NEW.id
      AND status IN ('active', 'paused');

    UPDATE public.donation_offers
    SET status = 'fully_claimed'
    WHERE batch_id = NEW.id
      AND status = 'open';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_batch_listings_and_offers ON public.inventory_batches;
CREATE TRIGGER trg_sync_batch_listings_and_offers
  AFTER UPDATE OF physical_quantity, reserved_quantity, status ON public.inventory_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_batch_listings_and_offers();

NOTIFY pgrst, 'reload schema';
