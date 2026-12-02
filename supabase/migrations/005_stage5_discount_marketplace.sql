-- ============================================================================
-- FreshLoop Stage 5 Migration: Smart Discount Marketplace
-- Tables: discount_listings, discount_orders
-- Atomic RPCs: reserve_discount_order, confirm_discount_pickup, cancel_discount_order
-- Run inside Supabase Dashboard -> SQL Editor -> New query.
-- ============================================================================

-- 1. DISCOUNT LISTINGS TABLE
CREATE TABLE IF NOT EXISTS public.discount_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id) ON DELETE CASCADE,
  risk_action_id uuid REFERENCES public.batch_risk_actions(id) ON DELETE SET NULL,
  original_unit_price numeric(12,2) NOT NULL CHECK (original_unit_price > 0),
  discounted_unit_price numeric(12,2) NOT NULL
    CHECK (discounted_unit_price > 0 AND discounted_unit_price < original_unit_price),
  discount_percent numeric(5,2) NOT NULL
    CHECK (discount_percent > 0 AND discount_percent < 100),
  listed_quantity numeric(12,3) NOT NULL CHECK (listed_quantity > 0),
  claimed_quantity numeric(12,3) NOT NULL DEFAULT 0 CHECK (claimed_quantity >= 0),
  pickup_deadline timestamptz NOT NULL,
  pickup_instructions text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'sold_out', 'expired', 'cancelled')),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_discount_listings_status_deadline
  ON public.discount_listings (status, pickup_deadline);

CREATE INDEX IF NOT EXISTS idx_discount_listings_shop_created
  ON public.discount_listings (shop_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_discount_listings_updated_at ON public.discount_listings;
CREATE TRIGGER trg_discount_listings_updated_at
  BEFORE UPDATE ON public.discount_listings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. DISCOUNT ORDERS TABLE
CREATE SEQUENCE IF NOT EXISTS public.order_code_seq START 1;

CREATE TABLE IF NOT EXISTS public.discount_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text NOT NULL UNIQUE,
  listing_id uuid NOT NULL REFERENCES public.discount_listings(id) ON DELETE RESTRICT,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price > 0),
  total_amount numeric(12,2) NOT NULL CHECK (total_amount > 0),
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'picked_up', 'cancelled', 'expired')),
  pickup_by timestamptz NOT NULL,
  customer_note text,
  confirmed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  picked_up_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_discount_orders_customer_created
  ON public.discount_orders (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_discount_orders_shop_created
  ON public.discount_orders (shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_discount_orders_listing_status
  ON public.discount_orders (listing_id, status);

-- 3. TRIGGERS: Hard safety lock on expired batches, auto order code, link queued risk action
CREATE OR REPLACE FUNCTION public.validate_discount_listing()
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
    RAISE EXCEPTION 'Listing shop_id and product_id must match the target batch.';
  END IF;

  SELECT status INTO v_shop_status
  FROM public.shops
  WHERE id = NEW.shop_id;

  v_available := v_batch.physical_quantity - v_batch.reserved_quantity;

  IF NEW.status = 'active' THEN
    IF v_shop_status <> 'active' THEN
      RAISE EXCEPTION 'Only active shops can publish marketplace discount listings.';
    END IF;

    IF v_batch.expiry_date < CURRENT_DATE OR v_batch.status = 'expired' THEN
      RAISE EXCEPTION 'Safety lock: expired batches cannot be listed on the Smart Discount Marketplace.';
    END IF;

    IF v_batch.status <> 'active' OR v_available <= 0 THEN
      RAISE EXCEPTION 'Batch % has no available non-expired stock to list.', v_batch.batch_code;
    END IF;

    IF NEW.pickup_deadline <= now() THEN
      RAISE EXCEPTION 'Pickup deadline must be in the future.';
    END IF;

    IF TG_OP = 'INSERT' AND NEW.listed_quantity > v_available THEN
      RAISE EXCEPTION 'Listed quantity (%) exceeds available stock (%).', NEW.listed_quantity, v_available;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_discount_listing ON public.discount_listings;
CREATE TRIGGER trg_validate_discount_listing
  BEFORE INSERT OR UPDATE ON public.discount_listings
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_discount_listing();

CREATE OR REPLACE FUNCTION public.mark_risk_action_published()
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

DROP TRIGGER IF EXISTS trg_mark_risk_action_published ON public.discount_listings;
CREATE TRIGGER trg_mark_risk_action_published
  AFTER INSERT ON public.discount_listings
  FOR EACH ROW
  EXECUTE FUNCTION public.mark_risk_action_published();

CREATE OR REPLACE FUNCTION public.generate_discount_order_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq bigint;
BEGIN
  IF NEW.order_code IS NULL OR trim(NEW.order_code) = '' THEN
    v_seq := nextval('public.order_code_seq');
    NEW.order_code := 'ORD-' || to_char(now() AT TIME ZONE 'Asia/Dhaka', 'YYYYMMDD') || '-' || lpad(v_seq::text, 3, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_generate_discount_order_code ON public.discount_orders;
CREATE TRIGGER trg_generate_discount_order_code
  BEFORE INSERT ON public.discount_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.generate_discount_order_code();

-- 4. ATOMIC RPCS (Two-step stock reservation -> pickup deduction / cancellation release)

-- 4A. Reserve Discount Order (increases reserved_quantity only; physical_quantity unchanged)
CREATE OR REPLACE FUNCTION public.reserve_discount_order(
  p_listing_id uuid,
  p_quantity numeric,
  p_customer_note text DEFAULT NULL
)
RETURNS public.discount_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_listing public.discount_listings%ROWTYPE;
  v_batch public.inventory_batches%ROWTYPE;
  v_shop_status text;
  v_batch_available numeric(12,3);
  v_listing_used numeric(12,3);
  v_listing_remaining numeric(12,3);
  v_max_reservable numeric(12,3);
  v_order public.discount_orders%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to reserve a deal.';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Reservation quantity must be greater than zero.';
  END IF;

  SELECT * INTO v_listing
  FROM public.discount_listings
  WHERE id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Discount listing not found.';
  END IF;

  IF v_listing.status <> 'active' THEN
    RAISE EXCEPTION 'This discount deal is no longer active (status: %).', v_listing.status;
  END IF;

  IF v_listing.pickup_deadline <= now() THEN
    UPDATE public.discount_listings SET status = 'expired' WHERE id = v_listing.id;
    RAISE EXCEPTION 'Pickup deadline for this deal has already passed.';
  END IF;

  SELECT status INTO v_shop_status FROM public.shops WHERE id = v_listing.shop_id;
  IF v_shop_status <> 'active' THEN
    RAISE EXCEPTION 'This shop is not currently active.';
  END IF;

  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = v_listing.batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Underlying inventory batch not found.';
  END IF;

  IF v_batch.expiry_date < CURRENT_DATE OR v_batch.status = 'expired' THEN
    UPDATE public.discount_listings SET status = 'expired' WHERE id = v_listing.id;
    RAISE EXCEPTION 'Safety lock: this batch has expired and cannot be reserved.';
  END IF;

  IF v_batch.status <> 'active' THEN
    RAISE EXCEPTION 'Batch is no longer active.';
  END IF;

  v_batch_available := v_batch.physical_quantity - v_batch.reserved_quantity;

  SELECT COALESCE(SUM(quantity), 0)
  INTO v_listing_used
  FROM public.discount_orders
  WHERE listing_id = v_listing.id
    AND status IN ('reserved', 'picked_up');

  v_listing_remaining := GREATEST(v_listing.listed_quantity - v_listing_used, 0);
  v_max_reservable := LEAST(v_batch_available, v_listing_remaining);

  IF v_max_reservable < p_quantity THEN
    RAISE EXCEPTION 'Only % unit(s) remain available for this deal.', v_max_reservable;
  END IF;

  -- Step 1 of two-step stock: increase reserved_quantity only
  UPDATE public.inventory_batches
  SET reserved_quantity = reserved_quantity + p_quantity
  WHERE id = v_batch.id;

  UPDATE public.discount_listings
  SET claimed_quantity = claimed_quantity + p_quantity,
      status = CASE WHEN (v_max_reservable - p_quantity) <= 0 THEN 'sold_out' ELSE status END
  WHERE id = v_listing.id;

  INSERT INTO public.discount_orders (
    order_code,
    listing_id,
    shop_id,
    batch_id,
    customer_id,
    quantity,
    unit_price,
    total_amount,
    status,
    pickup_by,
    customer_note
  )
  VALUES (
    '',
    v_listing.id,
    v_listing.shop_id,
    v_listing.batch_id,
    v_user_id,
    p_quantity,
    v_listing.discounted_unit_price,
    round(p_quantity * v_listing.discounted_unit_price, 2),
    'reserved',
    v_listing.pickup_deadline,
    NULLIF(trim(COALESCE(p_customer_note, '')), '')
  )
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 4B. Confirm Discount Pickup (atomically deducts both physical_quantity and reserved_quantity)
CREATE OR REPLACE FUNCTION public.confirm_discount_pickup(
  p_order_id uuid
)
RETURNS public.discount_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_order public.discount_orders%ROWTYPE;
  v_batch public.inventory_batches%ROWTYPE;
  v_new_physical numeric(12,3);
  v_new_reserved numeric(12,3);
  v_new_batch_status text;
  v_updated_order public.discount_orders%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_order
  FROM public.discount_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation order not found.';
  END IF;

  IF NOT public.is_shop_member(v_order.shop_id) THEN
    RAISE EXCEPTION 'Access denied: only shop members can confirm pickup.';
  END IF;

  IF v_order.status <> 'reserved' THEN
    RAISE EXCEPTION 'Only reserved orders can be confirmed for pickup (current status: %).', v_order.status;
  END IF;

  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = v_order.batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Underlying inventory batch not found.';
  END IF;

  IF v_batch.reserved_quantity < v_order.quantity OR v_batch.physical_quantity < v_order.quantity THEN
    RAISE EXCEPTION 'Batch stock mismatch on %; cannot complete pickup.', v_batch.batch_code;
  END IF;

  v_new_physical := v_batch.physical_quantity - v_order.quantity;
  v_new_reserved := v_batch.reserved_quantity - v_order.quantity;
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

  UPDATE public.discount_orders
  SET status = 'picked_up',
      picked_up_at = now(),
      confirmed_by = v_user_id
  WHERE id = v_order.id
  RETURNING * INTO v_updated_order;

  RETURN v_updated_order;
END;
$$;

-- 4C. Cancel Discount Order (safely releases reserved_quantity & reopens sold_out listing if valid)
CREATE OR REPLACE FUNCTION public.cancel_discount_order(
  p_order_id uuid
)
RETURNS public.discount_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_order public.discount_orders%ROWTYPE;
  v_batch public.inventory_batches%ROWTYPE;
  v_listing public.discount_listings%ROWTYPE;
  v_new_reserved numeric(12,3);
  v_new_available numeric(12,3);
  v_updated_order public.discount_orders%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_order
  FROM public.discount_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation order not found.';
  END IF;

  IF v_order.customer_id <> v_user_id AND NOT public.is_shop_member(v_order.shop_id) THEN
    RAISE EXCEPTION 'Access denied: you cannot cancel this reservation.';
  END IF;

  IF v_order.status <> 'reserved' THEN
    RAISE EXCEPTION 'Only active reserved orders can be cancelled (current status: %).', v_order.status;
  END IF;

  SELECT * INTO v_batch
  FROM public.inventory_batches
  WHERE id = v_order.batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Underlying inventory batch not found.';
  END IF;

  v_new_reserved := GREATEST(v_batch.reserved_quantity - v_order.quantity, 0);
  v_new_available := v_batch.physical_quantity - v_new_reserved;

  UPDATE public.inventory_batches
  SET reserved_quantity = v_new_reserved
  WHERE id = v_batch.id;

  UPDATE public.discount_orders
  SET status = 'cancelled',
      cancelled_at = now()
  WHERE id = v_order.id
  RETURNING * INTO v_updated_order;

  SELECT * INTO v_listing
  FROM public.discount_listings
  WHERE id = v_order.listing_id
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.discount_listings
    SET claimed_quantity = GREATEST(claimed_quantity - v_order.quantity, 0),
        status = CASE
          WHEN status = 'sold_out'
               AND pickup_deadline > now()
               AND v_batch.expiry_date >= CURRENT_DATE
               AND v_batch.status = 'active'
               AND v_new_available > 0
          THEN 'active'
          ELSE status
        END
    WHERE id = v_listing.id;
  END IF;

  RETURN v_updated_order;
END;
$$;

-- 5. CROSS-TABLE RLS HELPERS (So customers see listed product/batch details & shopkeepers see customer names on orders)
CREATE OR REPLACE FUNCTION public.is_product_publicly_listed(p_product_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.discount_listings dl
    WHERE dl.product_id = p_product_id AND dl.status IN ('active', 'sold_out')
  ) OR EXISTS (
    SELECT 1
    FROM public.discount_orders o
    JOIN public.discount_listings dl ON dl.id = o.listing_id
    WHERE dl.product_id = p_product_id AND o.customer_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_batch_publicly_listed(p_batch_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.discount_listings dl
    WHERE dl.batch_id = p_batch_id AND dl.status IN ('active', 'sold_out')
  ) OR EXISTS (
    SELECT 1 FROM public.discount_orders o
    WHERE o.batch_id = p_batch_id AND o.customer_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_customer_of_my_shop(p_customer_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.discount_orders o
    WHERE o.customer_id = p_customer_id AND public.is_shop_member(o.shop_id)
  );
$$;

-- 6. GRANTS & ROW LEVEL SECURITY (RLS)
GRANT SELECT, INSERT, UPDATE ON public.discount_listings TO authenticated;
GRANT SELECT ON public.discount_orders TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.order_code_seq TO authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_discount_order(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_discount_pickup(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_discount_order(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_product_publicly_listed(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_batch_publicly_listed(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_customer_of_my_shop(uuid) TO authenticated;

ALTER TABLE public.discount_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_orders ENABLE ROW LEVEL SECURITY;

-- DISCOUNT LISTINGS POLICIES
DROP POLICY IF EXISTS "Authenticated read active listings or own shop listings" ON public.discount_listings;
CREATE POLICY "Authenticated read active listings or own shop listings"
  ON public.discount_listings FOR SELECT
  TO authenticated
  USING (
    status IN ('active', 'sold_out')
    OR public.is_shop_member(shop_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "Shop members create listings" ON public.discount_listings;
CREATE POLICY "Shop members create listings"
  ON public.discount_listings FOR INSERT
  TO authenticated
  WITH CHECK (public.is_shop_member(shop_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS "Shop members or admins update listings" ON public.discount_listings;
CREATE POLICY "Shop members or admins update listings"
  ON public.discount_listings FOR UPDATE
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_member(shop_id) OR public.is_admin());

-- DISCOUNT ORDERS POLICIES (Reads by customer/shop/admin; mutations via atomic RPCs)
DROP POLICY IF EXISTS "Customers, shop members, and admins read discount orders" ON public.discount_orders;
CREATE POLICY "Customers, shop members, and admins read discount orders"
  ON public.discount_orders FOR SELECT
  TO authenticated
  USING (
    customer_id = auth.uid()
    OR public.is_shop_member(shop_id)
    OR public.is_admin()
  );

-- CROSS-TABLE READ POLICIES FOR LISTINGS & ORDERS
DROP POLICY IF EXISTS "Customers view products with marketplace listings" ON public.products;
CREATE POLICY "Customers view products with marketplace listings"
  ON public.products FOR SELECT
  TO authenticated
  USING (public.is_product_publicly_listed(id));

DROP POLICY IF EXISTS "Customers view batches with marketplace listings" ON public.inventory_batches;
CREATE POLICY "Customers view batches with marketplace listings"
  ON public.inventory_batches FOR SELECT
  TO authenticated
  USING (public.is_batch_publicly_listed(id));

DROP POLICY IF EXISTS "Shop members view customer profiles on shop orders" ON public.profiles;
CREATE POLICY "Shop members view customer profiles on shop orders"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.is_customer_of_my_shop(id));

NOTIFY pgrst, 'reload schema';
