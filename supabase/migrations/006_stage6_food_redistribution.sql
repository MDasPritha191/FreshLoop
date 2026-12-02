-- ============================================================================
-- FreshLoop Stage 6 Migration: Food Redistribution
-- Tables: donation_offers, donation_claims
-- Atomic RPCs: request_donation_claim, approve_donation_claim,
--              confirm_donation_collection, cancel_donation_claim
-- Run inside Supabase Dashboard -> SQL Editor -> New query.
-- ============================================================================

-- 1. DONATION OFFERS TABLE
CREATE TABLE IF NOT EXISTS public.donation_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id) ON DELETE CASCADE,
  risk_action_id uuid REFERENCES public.batch_risk_actions(id) ON DELETE SET NULL,
  offered_quantity numeric(12,3) NOT NULL CHECK (offered_quantity > 0),
  claimed_quantity numeric(12,3) NOT NULL DEFAULT 0 CHECK (claimed_quantity >= 0),
  estimated_retail_value numeric(12,2) NOT NULL DEFAULT 0 CHECK (estimated_retail_value >= 0),
  collection_deadline timestamptz NOT NULL,
  pickup_instructions text,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'fully_claimed', 'closed', 'expired')),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_donation_offers_status_deadline
  ON public.donation_offers (status, collection_deadline);

CREATE INDEX IF NOT EXISTS idx_donation_offers_shop_created
  ON public.donation_offers (shop_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_donation_offers_updated_at ON public.donation_offers;
CREATE TRIGGER trg_donation_offers_updated_at
  BEFORE UPDATE ON public.donation_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. DONATION CLAIMS TABLE (Food Bank Requests & Collections)
CREATE SEQUENCE IF NOT EXISTS public.donation_code_seq START 1;

CREATE TABLE IF NOT EXISTS public.donation_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_code text NOT NULL UNIQUE,
  offer_id uuid NOT NULL REFERENCES public.donation_offers(id) ON DELETE RESTRICT,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id) ON DELETE RESTRICT,
  food_bank_id uuid NOT NULL REFERENCES public.food_banks(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  status text NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('pending_approval', 'approved_reserved', 'collected', 'rejected', 'cancelled')),
  pickup_window_note text,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  collected_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  collected_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_donation_claims_food_bank_created
  ON public.donation_claims (food_bank_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_donation_claims_shop_created
  ON public.donation_claims (shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_donation_claims_offer_status
  ON public.donation_claims (offer_id, status);

-- 3. TRIGGERS: Hard safety lock on expired batches, auto claim code, link queued risk action
CREATE OR REPLACE FUNCTION public.validate_donation_offer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch public.inventory_batches%ROWTYPE;
  v_shop_status text;
  v_available numeric(12,3);
BEGIN
  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = NEW.batch_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target inventory batch does not exist.';
  END IF;

  IF v_batch.shop_id <> NEW.shop_id OR v_batch.product_id <> NEW.product_id THEN
    RAISE EXCEPTION 'Donation offer shop_id and product_id must match the target batch.';
  END IF;

  SELECT status INTO v_shop_status
  FROM public.shops
  WHERE id = NEW.shop_id;

  v_available := v_batch.physical_quantity - v_batch.reserved_quantity;

  IF NEW.status = 'open' THEN
    IF v_shop_status <> 'active' THEN
      RAISE EXCEPTION 'Only active shops can post surplus donation offers.';
    END IF;

    IF v_batch.expiry_date < CURRENT_DATE OR v_batch.status = 'expired' THEN
      RAISE EXCEPTION 'Safety lock: expired batches cannot be offered for donation.';
    END IF;

    IF v_batch.status <> 'active' OR v_available <= 0 THEN
      RAISE EXCEPTION 'Batch % has no available non-expired stock to offer.', v_batch.batch_code;
    END IF;

    IF NEW.collection_deadline <= now() THEN
      RAISE EXCEPTION 'Collection deadline must be in the future.';
    END IF;

    IF TG_OP = 'INSERT' AND NEW.offered_quantity > v_available THEN
      RAISE EXCEPTION 'Offered quantity (%) exceeds available stock (%).', NEW.offered_quantity, v_available;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_donation_offer ON public.donation_offers;
CREATE TRIGGER trg_validate_donation_offer
  BEFORE INSERT OR UPDATE ON public.donation_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_donation_offer();

CREATE OR REPLACE FUNCTION public.mark_donation_risk_action_published()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.risk_action_id IS NOT NULL THEN
    UPDATE public.batch_risk_actions
    SET status = 'published'
    WHERE id = NEW.risk_action_id
      AND shop_id = NEW.shop_id
      AND status = 'queued';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_mark_donation_risk_action_published ON public.donation_offers;
CREATE TRIGGER trg_mark_donation_risk_action_published
  AFTER INSERT ON public.donation_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.mark_donation_risk_action_published();

CREATE OR REPLACE FUNCTION public.generate_donation_claim_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq bigint;
BEGIN
  IF NEW.claim_code IS NULL OR trim(NEW.claim_code) = '' THEN
    v_seq := nextval('public.donation_code_seq');
    NEW.claim_code := 'DON-' || to_char(now() AT TIME ZONE 'Asia/Dhaka', 'YYYYMMDD') || '-' || lpad(v_seq::text, 3, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_generate_donation_claim_code ON public.donation_claims;
CREATE TRIGGER trg_generate_donation_claim_code
  BEFORE INSERT ON public.donation_claims
  FOR EACH ROW
  EXECUTE FUNCTION public.generate_donation_claim_code();

-- 4. SECURITY DEFINER RLS HELPERS (Prevent recursion; enforce verified food bank gate)
CREATE OR REPLACE FUNCTION public.is_verified_food_bank()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.food_banks
    WHERE user_id = auth.uid()
      AND verification_status IN ('verified', 'approved')
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_food_bank(p_food_bank_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.food_banks
    WHERE id = p_food_bank_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_food_bank_view_offer(p_offer_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    public.is_verified_food_bank()
    AND EXISTS (
      SELECT 1 FROM public.donation_offers o
      WHERE o.id = p_offer_id AND o.status = 'open'
    )
  ) OR EXISTS (
    SELECT 1 FROM public.donation_claims c
    WHERE c.offer_id = p_offer_id AND public.owns_food_bank(c.food_bank_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_product_in_open_donation(p_product_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    public.is_verified_food_bank()
    AND EXISTS (
      SELECT 1 FROM public.donation_offers o
      WHERE o.product_id = p_product_id AND o.status IN ('open', 'fully_claimed')
    )
  ) OR EXISTS (
    SELECT 1
    FROM public.donation_claims c
    JOIN public.donation_offers o ON o.id = c.offer_id
    WHERE o.product_id = p_product_id AND public.owns_food_bank(c.food_bank_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_batch_in_open_donation(p_batch_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    public.is_verified_food_bank()
    AND EXISTS (
      SELECT 1 FROM public.donation_offers o
      WHERE o.batch_id = p_batch_id AND o.status IN ('open', 'fully_claimed')
    )
  ) OR EXISTS (
    SELECT 1 FROM public.donation_claims c
    WHERE c.batch_id = p_batch_id AND public.owns_food_bank(c.food_bank_id)
  );
$$;

-- 5. FOUR ATOMIC RPCS (Verification gate + Hard Expiry Lock + Two-Step Stock)

-- 5A. Verified Food Bank requests a donation pickup (pending_approval; does not reserve yet)
CREATE OR REPLACE FUNCTION public.request_donation_claim(
  p_offer_id uuid,
  p_quantity numeric,
  p_pickup_window_note text DEFAULT NULL
)
RETURNS public.donation_claims
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_food_bank public.food_banks%ROWTYPE;
  v_offer public.donation_offers%ROWTYPE;
  v_batch public.inventory_batches%ROWTYPE;
  v_shop_status text;
  v_offer_remaining numeric(12,3);
  v_batch_available numeric(12,3);
  v_max_claimable numeric(12,3);
  v_claim public.donation_claims%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_food_bank
  FROM public.food_banks
  WHERE user_id = v_user_id;

  IF NOT FOUND OR v_food_bank.verification_status NOT IN ('verified', 'approved') THEN
    RAISE EXCEPTION 'Only admin-verified food banks can request surplus donations.';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Requested donation quantity must be greater than zero.';
  END IF;

  SELECT * INTO v_offer
  FROM public.donation_offers
  WHERE id = p_offer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Donation offer not found.';
  END IF;

  IF v_offer.status <> 'open' THEN
    RAISE EXCEPTION 'This donation offer is no longer open (status: %).', v_offer.status;
  END IF;

  IF v_offer.collection_deadline <= now() THEN
    UPDATE public.donation_offers SET status = 'expired' WHERE id = v_offer.id;
    RAISE EXCEPTION 'Collection deadline for this surplus offer has passed.';
  END IF;

  SELECT status INTO v_shop_status FROM public.shops WHERE id = v_offer.shop_id;
  IF v_shop_status <> 'active' THEN
    RAISE EXCEPTION 'This shop is not currently active.';
  END IF;

  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = v_offer.batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Underlying inventory batch not found.';
  END IF;

  IF v_batch.expiry_date < CURRENT_DATE OR v_batch.status = 'expired' THEN
    UPDATE public.donation_offers SET status = 'expired' WHERE id = v_offer.id;
    RAISE EXCEPTION 'Safety lock: expired batches cannot be requested for donation.';
  END IF;

  IF v_batch.status <> 'active' THEN
    RAISE EXCEPTION 'Underlying batch is no longer active.';
  END IF;

  v_offer_remaining := GREATEST(v_offer.offered_quantity - v_offer.claimed_quantity, 0);
  v_batch_available := v_batch.physical_quantity - v_batch.reserved_quantity;
  v_max_claimable := LEAST(v_offer_remaining, v_batch_available);

  IF v_max_claimable < p_quantity THEN
    RAISE EXCEPTION 'Only % unit(s) remain available to request on this offer.', v_max_claimable;
  END IF;

  INSERT INTO public.donation_claims (
    claim_code,
    offer_id,
    shop_id,
    batch_id,
    food_bank_id,
    requested_by,
    quantity,
    status,
    pickup_window_note
  )
  VALUES (
    '',
    v_offer.id,
    v_offer.shop_id,
    v_offer.batch_id,
    v_food_bank.id,
    v_user_id,
    p_quantity,
    'pending_approval',
    NULLIF(trim(COALESCE(p_pickup_window_note, '')), '')
  )
  RETURNING * INTO v_claim;

  RETURN v_claim;
END;
$$;

-- 5B. Shopkeeper approves claim (Step 1: reserves stock without deducting physical_quantity)
CREATE OR REPLACE FUNCTION public.approve_donation_claim(
  p_claim_id uuid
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
  IF v_batch_available < v_claim.quantity THEN
    RAISE EXCEPTION 'Insufficient available stock in batch % (available: %, requested: %).',
      v_batch.batch_code, v_batch_available, v_claim.quantity;
  END IF;

  v_offer_remaining := GREATEST(v_offer.offered_quantity - v_offer.claimed_quantity, 0);
  IF v_offer_remaining < v_claim.quantity THEN
    RAISE EXCEPTION 'Remaining offer quantity (%) is less than claim quantity (%).',
      v_offer_remaining, v_claim.quantity;
  END IF;

  -- Step 1 of two-step stock: increase reserved_quantity only
  UPDATE public.inventory_batches
  SET reserved_quantity = reserved_quantity + v_claim.quantity
  WHERE id = v_batch.id;

  v_new_claimed := v_offer.claimed_quantity + v_claim.quantity;
  UPDATE public.donation_offers
  SET claimed_quantity = v_new_claimed,
      status = CASE
        WHEN v_new_claimed >= offered_quantity OR (v_batch_available - v_claim.quantity) <= 0
        THEN 'fully_claimed'
        ELSE status
      END
  WHERE id = v_offer.id;

  UPDATE public.donation_claims
  SET status = 'approved_reserved',
      approved_by = v_user_id,
      approved_at = now()
  WHERE id = v_claim.id
  RETURNING * INTO v_updated_claim;

  RETURN v_updated_claim;
END;
$$;

-- 5C. Confirm Donation Collection (Step 2: deducts BOTH physical_quantity and reserved_quantity)
CREATE OR REPLACE FUNCTION public.confirm_donation_collection(
  p_claim_id uuid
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
  v_new_physical numeric(12,3);
  v_new_reserved numeric(12,3);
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

  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = v_claim.batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Underlying inventory batch not found.';
  END IF;

  IF v_batch.reserved_quantity < v_claim.quantity OR v_batch.physical_quantity < v_claim.quantity THEN
    RAISE EXCEPTION 'Batch stock mismatch on %; cannot complete collection.', v_batch.batch_code;
  END IF;

  v_new_physical := v_batch.physical_quantity - v_claim.quantity;
  v_new_reserved := v_batch.reserved_quantity - v_claim.quantity;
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
  SET status = 'collected',
      collected_by = v_user_id,
      collected_at = now()
  WHERE id = v_claim.id
  RETURNING * INTO v_updated_claim;

  SELECT * INTO v_offer FROM public.donation_offers WHERE id = v_claim.offer_id;
  IF FOUND AND v_offer.risk_action_id IS NOT NULL THEN
    UPDATE public.batch_risk_actions
    SET status = 'completed'
    WHERE id = v_offer.risk_action_id
      AND status = 'published';
  END IF;

  RETURN v_updated_claim;
END;
$$;

-- 5D. Cancel or Reject Donation Claim (releases reserved_quantity safely if previously approved)
CREATE OR REPLACE FUNCTION public.cancel_donation_claim(
  p_claim_id uuid
)
RETURNS public.donation_claims
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_is_shop boolean;
  v_is_bank boolean;
  v_claim public.donation_claims%ROWTYPE;
  v_offer public.donation_offers%ROWTYPE;
  v_batch public.inventory_batches%ROWTYPE;
  v_new_reserved numeric(12,3);
  v_new_available numeric(12,3);
  v_new_claimed numeric(12,3);
  v_next_status text;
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

  v_is_shop := public.is_shop_member(v_claim.shop_id);
  v_is_bank := public.owns_food_bank(v_claim.food_bank_id);

  IF NOT v_is_shop AND NOT v_is_bank THEN
    RAISE EXCEPTION 'Access denied: you cannot cancel or reject this claim.';
  END IF;

  IF v_claim.status NOT IN ('pending_approval', 'approved_reserved') THEN
    RAISE EXCEPTION 'Only pending or approved claims can be cancelled/rejected (current status: %).',
      v_claim.status;
  END IF;

  IF v_claim.status = 'approved_reserved' THEN
    SELECT * INTO v_batch
    FROM public.inventory_batches
    WHERE id = v_claim.batch_id
    FOR UPDATE;

    SELECT * INTO v_offer
    FROM public.donation_offers
    WHERE id = v_claim.offer_id
    FOR UPDATE;

    IF FOUND THEN
      v_new_reserved := GREATEST(v_batch.reserved_quantity - v_claim.quantity, 0);
      v_new_available := v_batch.physical_quantity - v_new_reserved;

      UPDATE public.inventory_batches
      SET reserved_quantity = v_new_reserved
      WHERE id = v_batch.id;

      v_new_claimed := GREATEST(v_offer.claimed_quantity - v_claim.quantity, 0);
      UPDATE public.donation_offers
      SET claimed_quantity = v_new_claimed,
          status = CASE
            WHEN status = 'fully_claimed'
                 AND collection_deadline > now()
                 AND v_batch.expiry_date >= CURRENT_DATE
                 AND v_batch.status = 'active'
                 AND v_new_available > 0
                 AND v_new_claimed < offered_quantity
            THEN 'open'
            ELSE status
          END
      WHERE id = v_offer.id;
    END IF;
  END IF;

  v_next_status := CASE
    WHEN v_claim.status = 'pending_approval' AND v_is_shop AND NOT v_is_bank THEN 'rejected'
    ELSE 'cancelled'
  END;

  UPDATE public.donation_claims
  SET status = v_next_status,
      cancelled_at = now()
  WHERE id = v_claim.id
  RETURNING * INTO v_updated_claim;

  RETURN v_updated_claim;
END;
$$;

-- 6. GRANTS & ROW LEVEL SECURITY (RLS)
GRANT SELECT, INSERT, UPDATE ON public.donation_offers TO authenticated;
GRANT SELECT ON public.donation_claims TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.donation_code_seq TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_verified_food_bank() TO authenticated;
GRANT EXECUTE ON FUNCTION public.owns_food_bank(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_food_bank_view_offer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_product_in_open_donation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_batch_in_open_donation(uuid) TO authenticated;

GRANT EXECUTE ON FUNCTION public.request_donation_claim(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_donation_claim(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_donation_collection(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_donation_claim(uuid) TO authenticated;

ALTER TABLE public.donation_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_claims ENABLE ROW LEVEL SECURITY;

-- DONATION OFFERS POLICIES
DROP POLICY IF EXISTS "Shop members, admins, and verified food banks read donation offers" ON public.donation_offers;
CREATE POLICY "Shop members, admins, and verified food banks read donation offers"
  ON public.donation_offers FOR SELECT
  TO authenticated
  USING (
    public.is_shop_member(shop_id)
    OR public.is_admin()
    OR public.can_food_bank_view_offer(id)
  );

DROP POLICY IF EXISTS "Shop members create donation offers" ON public.donation_offers;
CREATE POLICY "Shop members create donation offers"
  ON public.donation_offers FOR INSERT
  TO authenticated
  WITH CHECK (public.is_shop_member(shop_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS "Shop members or admins update donation offers" ON public.donation_offers;
CREATE POLICY "Shop members or admins update donation offers"
  ON public.donation_offers FOR UPDATE
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_member(shop_id) OR public.is_admin());

-- DONATION CLAIMS POLICIES (Reads by shop, owning food bank, or admin; mutations via atomic RPCs)
DROP POLICY IF EXISTS "Shop members, owning food banks, and admins read donation claims" ON public.donation_claims;
CREATE POLICY "Shop members, owning food banks, and admins read donation claims"
  ON public.donation_claims FOR SELECT
  TO authenticated
  USING (
    public.is_shop_member(shop_id)
    OR public.owns_food_bank(food_bank_id)
    OR public.is_admin()
  );

-- CROSS-TABLE READ POLICIES FOR VERIFIED FOOD BANKS
DROP POLICY IF EXISTS "Verified food banks view products in donation offers" ON public.products;
CREATE POLICY "Verified food banks view products in donation offers"
  ON public.products FOR SELECT
  TO authenticated
  USING (public.is_product_in_open_donation(id));

DROP POLICY IF EXISTS "Verified food banks view batches in donation offers" ON public.inventory_batches;
CREATE POLICY "Verified food banks view batches in donation offers"
  ON public.inventory_batches FOR SELECT
  TO authenticated
  USING (public.is_batch_in_open_donation(id));

NOTIFY pgrst, 'reload schema';
