-- ============================================================================
-- FreshLoop Stage 3 Migration: Digital Hal-Khata
-- Tables: categories, products, inventory_batches, sales_transactions
-- RPC: record_halkhata_sale (atomic FEFO stock deduction + sale recording)
-- Run inside Supabase Dashboard -> SQL Editor -> New query.
-- ============================================================================

-- 1. CATEGORIES TABLE (Extensible grocery categories for Bangladesh)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2),
  icon_name text NOT NULL DEFAULT 'Package',
  default_shelf_life_days integer NOT NULL DEFAULT 7 CHECK (default_shelf_life_days > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.categories (name, icon_name, default_shelf_life_days)
VALUES
  ('Vegetables', 'Sprout', 5),
  ('Fruits', 'Apple', 6),
  ('Dairy & Eggs', 'Milk', 7),
  ('Bakery & Snacks', 'Cookie', 4),
  ('Rice, Lentils & Grains', 'Wheat', 180),
  ('Fish & Meat', 'Fish', 3),
  ('Beverages & Condiments', 'CupSoda', 90)
ON CONFLICT (name) DO NOTHING;

-- ============================================================================
-- 2. PRODUCTS TABLE (Belongs to a shop, not an individual user)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  unit text NOT NULL CHECK (char_length(trim(unit)) >= 1),
  default_selling_price numeric(12,2) NOT NULL CHECK (default_selling_price >= 0),
  low_stock_threshold numeric(12,3) NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_shop_name_unique
  ON public.products (shop_id, lower(trim(name)));

CREATE INDEX IF NOT EXISTS idx_products_shop_active
  ON public.products (shop_id, is_active);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. INVENTORY BATCHES TABLE (Batch-level tracking + physical vs reserved)
-- ============================================================================
CREATE SEQUENCE IF NOT EXISTS public.batch_code_seq START 1;

CREATE TABLE IF NOT EXISTS public.inventory_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  batch_code text NOT NULL,
  physical_quantity numeric(12,3) NOT NULL CHECK (physical_quantity >= 0),
  reserved_quantity numeric(12,3) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  available_quantity numeric(12,3) GENERATED ALWAYS AS (physical_quantity - reserved_quantity) STORED,
  cost_price_per_unit numeric(12,2) NOT NULL CHECK (cost_price_per_unit >= 0),
  selling_price_per_unit numeric(12,2) NOT NULL CHECK (selling_price_per_unit >= 0),
  purchased_date date NOT NULL DEFAULT CURRENT_DATE,
  expiry_date date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'depleted', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_reserved_lte_physical CHECK (reserved_quantity <= physical_quantity),
  CONSTRAINT chk_expiry_gte_purchased CHECK (expiry_date >= purchased_date),
  UNIQUE (shop_id, batch_code)
);

CREATE INDEX IF NOT EXISTS idx_batches_shop_product_fefo
  ON public.inventory_batches (shop_id, product_id, status, expiry_date ASC);

DROP TRIGGER IF EXISTS trg_batches_updated_at ON public.inventory_batches;
CREATE TRIGGER trg_batches_updated_at
  BEFORE UPDATE ON public.inventory_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Ensure batch.shop_id matches product.shop_id and auto-generate readable B-YYYYMMDD-XXX code
CREATE OR REPLACE FUNCTION public.prepare_inventory_batch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product_shop_id uuid;
  v_seq_num bigint;
BEGIN
  SELECT shop_id INTO v_product_shop_id
  FROM public.products
  WHERE id = NEW.product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product does not exist.';
  END IF;

  IF v_product_shop_id <> NEW.shop_id THEN
    RAISE EXCEPTION 'Batch shop_id must match the product shop_id.';
  END IF;

  IF NEW.batch_code IS NULL OR trim(NEW.batch_code) = '' THEN
    v_seq_num := nextval('public.batch_code_seq');
    NEW.batch_code := 'B-' || to_char(NEW.purchased_date, 'YYYYMMDD') || '-' || lpad(v_seq_num::text, 3, '0');
  END IF;

  IF NEW.expiry_date < CURRENT_DATE THEN
    NEW.status := 'expired';
  ELSIF NEW.physical_quantity = 0 THEN
    NEW.status := 'depleted';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prepare_inventory_batch ON public.inventory_batches;
CREATE TRIGGER trg_prepare_inventory_batch
  BEFORE INSERT OR UPDATE ON public.inventory_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_inventory_batch();

-- ============================================================================
-- 4. SALES TRANSACTIONS TABLE (Digital Hal-Khata Ledger)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sales_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id) ON DELETE RESTRICT,
  quantity_sold numeric(12,3) NOT NULL CHECK (quantity_sold > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  total_amount numeric(12,2) NOT NULL CHECK (total_amount >= 0),
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'bkash', 'nagad', 'card', 'due')),
  customer_note text,
  sold_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_shop_created_at
  ON public.sales_transactions (shop_id, created_at DESC);

-- ============================================================================
-- 5. ATOMIC RPC: record_halkhata_sale (FEFO + row-level lock + expired guard)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_halkhata_sale(
  p_shop_id uuid,
  p_product_id uuid,
  p_batch_id uuid DEFAULT NULL,
  p_quantity numeric DEFAULT NULL,
  p_unit_price numeric DEFAULT NULL,
  p_payment_method text DEFAULT 'cash',
  p_customer_note text DEFAULT NULL
)
RETURNS public.sales_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_batch public.inventory_batches%ROWTYPE;
  v_available numeric(12,3);
  v_new_physical numeric(12,3);
  v_new_status text;
  v_sale public.sales_transactions%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Access denied: you are not a member of this shop.';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity sold must be greater than zero.';
  END IF;

  IF p_unit_price IS NULL OR p_unit_price < 0 THEN
    RAISE EXCEPTION 'Unit price must be zero or greater.';
  END IF;

  IF p_payment_method NOT IN ('cash', 'bkash', 'nagad', 'card', 'due') THEN
    RAISE EXCEPTION 'Invalid payment method.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.products
    WHERE id = p_product_id AND shop_id = p_shop_id
  ) THEN
    RAISE EXCEPTION 'Product does not belong to this shop.';
  END IF;

  IF p_batch_id IS NULL THEN
    -- FEFO: Pick earliest expiring active non-expired batch with enough available quantity
    SELECT *
    INTO v_batch
    FROM public.inventory_batches
    WHERE shop_id = p_shop_id
      AND product_id = p_product_id
      AND status = 'active'
      AND expiry_date >= CURRENT_DATE
      AND (physical_quantity - reserved_quantity) >= p_quantity
    ORDER BY expiry_date ASC, created_at ASC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No active non-expired batch has enough available stock for this sale.';
    END IF;
  ELSE
    SELECT *
    INTO v_batch
    FROM public.inventory_batches
    WHERE id = p_batch_id
      AND shop_id = p_shop_id
      AND product_id = p_product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected batch was not found for this shop and product.';
    END IF;

    IF v_batch.expiry_date < CURRENT_DATE OR v_batch.status = 'expired' THEN
      RAISE EXCEPTION 'Expired batches cannot be sold.';
    END IF;

    IF v_batch.status <> 'active' THEN
      RAISE EXCEPTION 'Only active batches can be sold.';
    END IF;

    v_available := v_batch.physical_quantity - v_batch.reserved_quantity;
    IF v_available < p_quantity THEN
      RAISE EXCEPTION 'Insufficient available stock in batch % (available: %, requested: %).',
        v_batch.batch_code, v_available, p_quantity;
    END IF;
  END IF;

  v_new_physical := v_batch.physical_quantity - p_quantity;
  v_new_status := CASE WHEN v_new_physical = 0 THEN 'depleted' ELSE 'active' END;

  UPDATE public.inventory_batches
  SET physical_quantity = v_new_physical,
      status = v_new_status
  WHERE id = v_batch.id;

  INSERT INTO public.sales_transactions (
    shop_id,
    product_id,
    batch_id,
    quantity_sold,
    unit_price,
    total_amount,
    payment_method,
    customer_note,
    sold_by
  )
  VALUES (
    p_shop_id,
    p_product_id,
    v_batch.id,
    p_quantity,
    p_unit_price,
    round(p_quantity * p_unit_price, 2),
    p_payment_method,
    NULLIF(trim(COALESCE(p_customer_note, '')), ''),
    v_user_id
  )
  RETURNING * INTO v_sale;

  RETURN v_sale;
END;
$$;

-- ============================================================================
-- 6. GRANTS & ROW LEVEL SECURITY (RLS)
-- ============================================================================
GRANT SELECT ON public.categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.inventory_batches TO authenticated;
GRANT SELECT ON public.sales_transactions TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.batch_code_seq TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_halkhata_sale(uuid, uuid, uuid, numeric, numeric, text, text) TO authenticated;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_transactions ENABLE ROW LEVEL SECURITY;

-- CATEGORIES: All authenticated users can read; only admins can modify
DROP POLICY IF EXISTS "Authenticated users read categories" ON public.categories;
CREATE POLICY "Authenticated users read categories"
  ON public.categories FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage categories" ON public.categories;
CREATE POLICY "Admins manage categories"
  ON public.categories FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- PRODUCTS: Shop members manage their shop's products
DROP POLICY IF EXISTS "Shop members or admins read products" ON public.products;
CREATE POLICY "Shop members or admins read products"
  ON public.products FOR SELECT
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin());

DROP POLICY IF EXISTS "Shop members insert products" ON public.products;
CREATE POLICY "Shop members insert products"
  ON public.products FOR INSERT
  TO authenticated
  WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS "Shop members update products" ON public.products;
CREATE POLICY "Shop members update products"
  ON public.products FOR UPDATE
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_member(shop_id) OR public.is_admin());

DROP POLICY IF EXISTS "Shop members delete products" ON public.products;
CREATE POLICY "Shop members delete products"
  ON public.products FOR DELETE
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin());

-- INVENTORY BATCHES: Shop members manage their shop's batches
DROP POLICY IF EXISTS "Shop members or admins read batches" ON public.inventory_batches;
CREATE POLICY "Shop members or admins read batches"
  ON public.inventory_batches FOR SELECT
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin());

DROP POLICY IF EXISTS "Shop members insert batches" ON public.inventory_batches;
CREATE POLICY "Shop members insert batches"
  ON public.inventory_batches FOR INSERT
  TO authenticated
  WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS "Shop members update batches" ON public.inventory_batches;
CREATE POLICY "Shop members update batches"
  ON public.inventory_batches FOR UPDATE
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_member(shop_id) OR public.is_admin());

-- SALES TRANSACTIONS: Shop members or admins read; inserts happen via record_halkhata_sale RPC
DROP POLICY IF EXISTS "Shop members or admins read sales" ON public.sales_transactions;
CREATE POLICY "Shop members or admins read sales"
  ON public.sales_transactions FOR SELECT
  TO authenticated
  USING (public.is_shop_member(shop_id) OR public.is_admin());
