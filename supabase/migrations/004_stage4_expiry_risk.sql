-- ============================================================================
-- FreshLoop Stage 4 Migration: Expiry Monitoring & AI Risk Prediction
-- Tables: batch_risk_actions
-- RPC: discard_expired_batch (atomic write-off for expired batches)
-- Run inside Supabase Dashboard -> SQL Editor -> New query.
-- ============================================================================

-- 1. BATCH RISK ACTIONS TABLE (Audit log & queue for markdown / donation / write-off)
CREATE TABLE IF NOT EXISTS public.batch_risk_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  action_type text NOT NULL
    CHECK (action_type IN ('markdown_queued', 'donation_queued', 'discarded_expired')),
  recommended_discount_pct numeric(5,2)
    CHECK (recommended_discount_pct IS NULL OR (recommended_discount_pct >= 0 AND recommended_discount_pct <= 95)),
  suggested_price numeric(12,2)
    CHECK (suggested_price IS NULL OR suggested_price >= 0),
  quantity_flagged numeric(12,3) NOT NULL CHECK (quantity_flagged > 0),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'published', 'completed', 'cancelled')),
  notes text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_batch_risk_actions_shop_created
  ON public.batch_risk_actions (shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_batch_risk_actions_batch_status
  ON public.batch_risk_actions (batch_id, status);

-- 2. HARD SAFETY TRIGGER: Prevent expired batches from ever being queued for discount or donation
CREATE OR REPLACE FUNCTION public.validate_batch_risk_action()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch public.inventory_batches%ROWTYPE;
  v_available numeric(12,3);
BEGIN
  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = NEW.batch_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target batch does not exist.';
  END IF;

  IF v_batch.shop_id <> NEW.shop_id OR v_batch.product_id <> NEW.product_id THEN
    RAISE EXCEPTION 'Risk action shop_id and product_id must match the target batch.';
  END IF;

  IF NEW.action_type IN ('markdown_queued', 'donation_queued')
     AND NEW.status IN ('queued', 'published') THEN
    IF v_batch.expiry_date < CURRENT_DATE OR v_batch.status = 'expired' THEN
      RAISE EXCEPTION 'Safety lock: expired batches cannot be queued for discount or donation.';
    END IF;

    IF v_batch.status <> 'active' THEN
      RAISE EXCEPTION 'Only active batches can be queued for discount or donation.';
    END IF;

    v_available := v_batch.physical_quantity - v_batch.reserved_quantity;
    IF v_available < NEW.quantity_flagged THEN
      RAISE EXCEPTION 'Insufficient available stock in batch % (available: %, flagged: %).',
        v_batch.batch_code, v_available, NEW.quantity_flagged;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_batch_risk_action ON public.batch_risk_actions;
CREATE TRIGGER trg_validate_batch_risk_action
  BEFORE INSERT OR UPDATE ON public.batch_risk_actions
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_batch_risk_action();

-- 3. ATOMIC RPC: discard_expired_batch
-- Formally logs an expired batch write-off and sets physical_quantity = 0, status = 'expired'.
CREATE OR REPLACE FUNCTION public.discard_expired_batch(
  p_shop_id uuid,
  p_batch_id uuid,
  p_notes text DEFAULT NULL
)
RETURNS public.batch_risk_actions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_batch public.inventory_batches%ROWTYPE;
  v_write_off_qty numeric(12,3);
  v_action public.batch_risk_actions%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Access denied: you are not a member of this shop.';
  END IF;

  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = p_batch_id AND shop_id = p_shop_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch not found for this shop.';
  END IF;

  IF v_batch.expiry_date >= CURRENT_DATE AND v_batch.status <> 'expired' THEN
    RAISE EXCEPTION 'Only expired batches (expiry_date before today) can be discarded as expired write-offs.';
  END IF;

  IF v_batch.reserved_quantity > 0 THEN
    RAISE EXCEPTION 'Release active reservations on batch % before logging an expired write-off.',
      v_batch.batch_code;
  END IF;

  v_write_off_qty := v_batch.physical_quantity;
  IF v_write_off_qty <= 0 THEN
    RAISE EXCEPTION 'Batch % already has zero physical stock.', v_batch.batch_code;
  END IF;

  UPDATE public.inventory_batches
  SET physical_quantity = 0,
      status = 'expired'
  WHERE id = v_batch.id;

  -- Cancel any previously queued markdown/donation entries on this expired batch
  UPDATE public.batch_risk_actions
  SET status = 'cancelled'
  WHERE batch_id = v_batch.id
    AND status = 'queued'
    AND action_type IN ('markdown_queued', 'donation_queued');

  INSERT INTO public.batch_risk_actions (
    shop_id,
    batch_id,
    product_id,
    action_type,
    recommended_discount_pct,
    suggested_price,
    quantity_flagged,
    status,
    notes,
    created_by
  )
  VALUES (
    p_shop_id,
    v_batch.id,
    v_batch.product_id,
    'discarded_expired',
    NULL,
    NULL,
    v_write_off_qty,
    'completed',
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    v_user_id
  )
  RETURNING * INTO v_action;

  RETURN v_action;
END;
$$;

-- 4. GRANTS & ROW LEVEL SECURITY (RLS)
-- Note: shops UPDATE policy from 001_stage2_auth_orgs.sql already allows shop members
-- to update critical_threshold_days and warning_threshold_days.
GRANT SELECT, INSERT, UPDATE ON public.batch_risk_actions TO authenticated;
GRANT EXECUTE ON FUNCTION public.discard_expired_batch(uuid, uuid, text) TO authenticated;

ALTER TABLE public.batch_risk_actions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Shop members or admins read batch risk actions" ON public.batch_risk_actions;
CREATE POLICY "Shop members or admins read batch risk actions"
  ON public.batch_risk_actions FOR SELECT
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin());

DROP POLICY IF EXISTS "Shop members insert batch risk actions" ON public.batch_risk_actions;
CREATE POLICY "Shop members insert batch risk actions"
  ON public.batch_risk_actions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_shop_member(shop_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS "Shop members update batch risk actions" ON public.batch_risk_actions;
CREATE POLICY "Shop members update batch risk actions"
  ON public.batch_risk_actions FOR UPDATE
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_member(shop_id) OR public.is_admin());

NOTIFY pgrst, 'reload schema';
