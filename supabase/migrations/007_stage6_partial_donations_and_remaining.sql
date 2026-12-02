-- ============================================================================
-- FreshLoop Stage 6 Patch Migration: Partial Donation Approvals & Collections
-- Ensures uncollected / unapproved remainder stays OPEN for other food banks.
-- Run inside Supabase Dashboard -> SQL Editor -> New query.
-- ============================================================================

DROP FUNCTION IF EXISTS public.approve_donation_claim(uuid);
CREATE OR REPLACE FUNCTION public.approve_donation_claim(
  p_claim_id uuid,
  p_approved_quantity numeric DEFAULT NULL
)
RETURNS public.donation_claims
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_claim public.donation_claims%ROWTYPE;
  v_offer public.donation_offers%ROWTYPE;
  v_batch public.inventory_batches%ROWTYPE;
  v_batch_available numeric(12,3);
  v_offer_remaining numeric(12,3);
  v_qty_to_approve numeric(12,3);
  v_new_claimed numeric(12,3);
  v_updated_claim public.donation_claims%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_claim
  FROM public.donation_claims
  WHERE id = p_claim_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Donation claim not found.';
  END IF;

  IF NOT public.is_shop_member(v_claim.shop_id) THEN
    RAISE EXCEPTION 'Access denied: only shop members can approve donation requests.';
  END IF;

  IF v_claim.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'Only pending_approval claims can be approved (current status: %).', v_claim.status;
  END IF;

  v_qty_to_approve := COALESCE(p_approved_quantity, v_claim.quantity);
  IF v_qty_to_approve <= 0 OR v_qty_to_approve > v_claim.quantity THEN
    RAISE EXCEPTION 'Approved quantity (%) must be greater than 0 and at most requested quantity (%).',
      v_qty_to_approve, v_claim.quantity;
  END IF;

  SELECT * INTO v_offer
  FROM public.donation_offers
  WHERE id = v_claim.offer_id
  FOR UPDATE;

  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = v_claim.batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Underlying batch not found.';
  END IF;

  IF v_batch.expiry_date < CURRENT_DATE OR v_batch.status = 'expired' THEN
    UPDATE public.donation_offers SET status = 'expired' WHERE id = v_offer.id;
    RAISE EXCEPTION 'Safety lock: expired batches cannot be approved for donation.';
  END IF;

  IF v_batch.status <> 'active' THEN
    RAISE EXCEPTION 'Underlying batch is not active.';
  END IF;

  v_batch_available := v_batch.physical_quantity - v_batch.reserved_quantity;
  IF v_batch_available < v_qty_to_approve THEN
    RAISE EXCEPTION 'Insufficient available stock in batch % (available: %, approved: %).',
      v_batch.batch_code, v_batch_available, v_qty_to_approve;
  END IF;

  v_offer_remaining := GREATEST(v_offer.offered_quantity - v_offer.claimed_quantity, 0);
  IF v_offer_remaining < v_qty_to_approve THEN
    RAISE EXCEPTION 'Remaining offer quantity (%) is less than approved quantity (%).',
      v_offer_remaining, v_qty_to_approve;
  END IF;

  -- Step 1 of two-step stock: reserve only the approved quantity
  UPDATE public.inventory_batches
  SET reserved_quantity = reserved_quantity + v_qty_to_approve
  WHERE id = v_batch.id;

  v_new_claimed := v_offer.claimed_quantity + v_qty_to_approve;
  UPDATE public.donation_offers
  SET claimed_quantity = v_new_claimed,
      status = CASE
        WHEN v_new_claimed >= offered_quantity OR (v_batch_available - v_qty_to_approve) <= 0
        THEN 'fully_claimed'
        ELSE 'open'
      END
  WHERE id = v_offer.id;

  UPDATE public.donation_claims
  SET quantity = v_qty_to_approve,
      status = 'approved_reserved',
      approved_by = v_user_id,
      approved_at = now()
  WHERE id = v_claim.id
  RETURNING * INTO v_updated_claim;

  RETURN v_updated_claim;
END;
$$;

DROP FUNCTION IF EXISTS public.confirm_donation_collection(uuid);
CREATE OR REPLACE FUNCTION public.confirm_donation_collection(
  p_claim_id uuid,
  p_collected_quantity numeric DEFAULT NULL
)
RETURNS public.donation_claims
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_claim public.donation_claims%ROWTYPE;
  v_offer public.donation_offers%ROWTYPE;
  v_batch public.inventory_batches%ROWTYPE;
  v_qty_collected numeric(12,3);
  v_unused_qty numeric(12,3);
  v_new_physical numeric(12,3);
  v_new_reserved numeric(12,3);
  v_new_available numeric(12,3);
  v_new_claimed numeric(12,3);
  v_new_batch_status text;
  v_updated_claim public.donation_claims%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_claim
  FROM public.donation_claims
  WHERE id = p_claim_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Donation claim not found.';
  END IF;

  IF NOT public.is_shop_member(v_claim.shop_id) AND NOT public.owns_food_bank(v_claim.food_bank_id) THEN
    RAISE EXCEPTION 'Access denied: only the shop or claiming food bank can confirm collection.';
  END IF;

  IF v_claim.status <> 'approved_reserved' THEN
    RAISE EXCEPTION 'Only approved_reserved claims can be marked collected (current status: %).',
      v_claim.status;
  END IF;

  v_qty_collected := COALESCE(p_collected_quantity, v_claim.quantity);
  IF v_qty_collected <= 0 OR v_qty_collected > v_claim.quantity THEN
    RAISE EXCEPTION 'Collected quantity (%) must be greater than 0 and at most approved quantity (%).',
      v_qty_collected, v_claim.quantity;
  END IF;

  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = v_claim.batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Underlying inventory batch not found.';
  END IF;

  IF v_batch.reserved_quantity < v_claim.quantity OR v_batch.physical_quantity < v_qty_collected THEN
    RAISE EXCEPTION 'Batch stock mismatch on %; cannot complete collection.', v_batch.batch_code;
  END IF;

  v_unused_qty := v_claim.quantity - v_qty_collected;
  v_new_physical := v_batch.physical_quantity - v_qty_collected;
  v_new_reserved := v_batch.reserved_quantity - v_claim.quantity;
  v_new_available := v_new_physical - v_new_reserved;

  v_new_batch_status := CASE
    WHEN v_batch.expiry_date < CURRENT_DATE THEN 'expired'
    WHEN v_new_physical = 0 THEN 'depleted'
    ELSE 'active'
  END;

  UPDATE public.inventory_batches
  SET physical_quantity = v_new_physical,
      reserved_quantity = v_new_reserved,
      status = v_new_batch_status
  WHERE id = v_batch.id;

  UPDATE public.donation_claims
  SET quantity = v_qty_collected,
      status = 'collected',
      collected_by = v_user_id,
      collected_at = now()
  WHERE id = v_claim.id
  RETURNING * INTO v_updated_claim;

  SELECT * INTO v_offer
  FROM public.donation_offers
  WHERE id = v_claim.offer_id
  FOR UPDATE;

  IF FOUND THEN
    v_new_claimed := GREATEST(v_offer.claimed_quantity - v_unused_qty, 0);
    UPDATE public.donation_offers
    SET claimed_quantity = v_new_claimed,
        status = CASE
          WHEN v_new_claimed < offered_quantity
               AND collection_deadline > now()
               AND v_batch.expiry_date >= CURRENT_DATE
               AND v_new_batch_status = 'active'
               AND v_new_available > 0
          THEN 'open'
          WHEN v_new_claimed >= offered_quantity OR v_new_available <= 0
          THEN 'fully_claimed'
          ELSE status
        END
    WHERE id = v_offer.id;

    IF v_offer.risk_action_id IS NOT NULL AND v_new_claimed >= v_offer.offered_quantity THEN
      UPDATE public.batch_risk_actions
      SET status = 'completed'
      WHERE id = v_offer.risk_action_id
        AND status = 'published';
    END IF;
  END IF;

  RETURN v_updated_claim;
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_donation_claim(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_donation_collection(uuid, numeric) TO authenticated;

NOTIFY pgrst, 'reload schema';
