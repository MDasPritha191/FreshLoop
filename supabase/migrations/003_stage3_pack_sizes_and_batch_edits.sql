-- ============================================================================
-- FreshLoop Stage 3 Patch Migration: Pack/Unit Sizes & Locked Batch Expiry Edit
-- Run inside Supabase Dashboard -> SQL Editor -> New query.
-- Safe to run on top of 002_stage3_digital_halkhata.sql without losing data.
-- ============================================================================

-- 1. Add package_size and package_unit to products
-- Example: Milk Mini Pack -> package_size = 50, package_unit = 'ml', unit = 'pack'
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS package_size numeric(12,3) NOT NULL DEFAULT 1 CHECK (package_size > 0),
  ADD COLUMN IF NOT EXISTS package_unit text NOT NULL DEFAULT 'pcs' CHECK (char_length(trim(package_unit)) >= 1);

-- 2. Lock expiry_date on inventory_batches updates & recalculate active/depleted status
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
  IF TG_OP = 'UPDATE' AND NEW.expiry_date IS DISTINCT FROM OLD.expiry_date THEN
    RAISE EXCEPTION 'Expiry date is locked and cannot be modified after batch creation.';
  END IF;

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
  ELSE
    NEW.status := 'active';
  END IF;

  RETURN NEW;
END;
$$;

-- Reload PostgREST schema cache so the API immediately recognizes new columns
NOTIFY pgrst, 'reload schema';
