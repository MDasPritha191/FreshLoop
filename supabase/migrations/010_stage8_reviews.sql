-- Stage 8: Trust & Reviews System (Customer -> Shop & Food Bank, Food Bank -> Shop Only)
-- Enforces role-based review permissions, single review per target (editable),
-- and live schema exposure for PostgREST.

CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reviewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewer_name text NOT NULL,
  reviewer_role text NOT NULL CHECK (reviewer_role IN ('customer', 'food_bank')),
  target_type text NOT NULL CHECK (target_type IN ('shop', 'food_bank')),
  target_shop_id uuid REFERENCES public.shops(id) ON DELETE CASCADE,
  target_food_bank_id uuid REFERENCES public.food_banks(id) ON DELETE CASCADE,
  target_name text NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL CHECK (char_length(trim(comment)) >= 3 AND char_length(comment) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reviews_single_target_check CHECK (
    (target_type = 'shop' AND target_shop_id IS NOT NULL AND target_food_bank_id IS NULL)
    OR (target_type = 'food_bank' AND target_food_bank_id IS NOT NULL AND target_shop_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_reviews_target_shop
  ON public.reviews(target_shop_id, created_at DESC)
  WHERE target_type = 'shop';

CREATE INDEX IF NOT EXISTS idx_reviews_target_food_bank
  ON public.reviews(target_food_bank_id, created_at DESC)
  WHERE target_type = 'food_bank';

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_unique_reviewer_shop
  ON public.reviews(reviewer_id, target_shop_id)
  WHERE target_type = 'shop';

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_unique_reviewer_food_bank
  ON public.reviews(reviewer_id, target_food_bank_id)
  WHERE target_type = 'food_bank';

CREATE OR REPLACE FUNCTION public.validate_and_populate_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_role text;
  v_full_name text;
  v_shop_status text;
  v_shop_name text;
  v_fb_status text;
  v_fb_name text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit a review.';
  END IF;

  SELECT role, COALESCE(NULLIF(trim(full_name), ''), 'FreshLoop Member')
  INTO v_role, v_full_name
  FROM public.profiles
  WHERE id = v_uid;

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Profile not found for current user.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.reviewer_id := v_uid;
    NEW.reviewer_name := v_full_name;
    NEW.reviewer_role := v_role;
    NEW.comment := trim(NEW.comment);

    IF v_role = 'customer' THEN
      IF NEW.target_type = 'shop' THEN
        SELECT status, name INTO v_shop_status, v_shop_name
        FROM public.shops
        WHERE id = NEW.target_shop_id;

        IF v_shop_status IS NULL OR v_shop_status <> 'active' THEN
          RAISE EXCEPTION 'You can only review active shops.';
        END IF;
        NEW.target_name := v_shop_name;
      ELSIF NEW.target_type = 'food_bank' THEN
        SELECT verification_status, organization_name INTO v_fb_status, v_fb_name
        FROM public.food_banks
        WHERE id = NEW.target_food_bank_id;

        IF v_fb_status IS NULL OR v_fb_status NOT IN ('verified', 'approved') THEN
          RAISE EXCEPTION 'You can only review verified food banks.';
        END IF;
        NEW.target_name := v_fb_name;
      ELSE
        RAISE EXCEPTION 'Invalid review target type.';
      END IF;
    ELSIF v_role = 'food_bank' THEN
      IF NOT public.is_verified_food_bank() THEN
        RAISE EXCEPTION 'Only verified food banks can submit reviews.';
      END IF;

      IF NEW.target_type <> 'shop' THEN
        RAISE EXCEPTION 'Food banks can only rate and review shops.';
      END IF;

      SELECT status, name INTO v_shop_status, v_shop_name
      FROM public.shops
      WHERE id = NEW.target_shop_id;

      IF v_shop_status IS NULL OR v_shop_status <> 'active' THEN
        RAISE EXCEPTION 'You can only review active shops.';
      END IF;
      NEW.target_name := v_shop_name;
    ELSE
      RAISE EXCEPTION 'Only customers and verified food banks can submit reviews.';
    END IF;

    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- UPDATE guard: only allow rating/comment changes for non-admins
  IF NOT public.is_admin() THEN
    IF NEW.reviewer_id <> OLD.reviewer_id
       OR NEW.reviewer_role <> OLD.reviewer_role
       OR NEW.target_type <> OLD.target_type
       OR NEW.target_shop_id IS DISTINCT FROM OLD.target_shop_id
       OR NEW.target_food_bank_id IS DISTINCT FROM OLD.target_food_bank_id THEN
      RAISE EXCEPTION 'Cannot change review target or ownership.';
    END IF;
    NEW.reviewer_name := v_full_name;
    NEW.target_name := OLD.target_name;
  END IF;

  NEW.comment := trim(NEW.comment);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_and_populate_review ON public.reviews;
CREATE TRIGGER trg_validate_and_populate_review
  BEFORE INSERT OR UPDATE ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_and_populate_review();

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.reviews TO authenticated;

DROP POLICY IF EXISTS "Anyone can view reviews" ON public.reviews;
CREATE POLICY "Anyone can view reviews"
  ON public.reviews
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Customers and verified food banks can insert allowed reviews" ON public.reviews;
CREATE POLICY "Customers and verified food banks can insert allowed reviews"
  ON public.reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reviewer_id = auth.uid()
    AND (
      (public.current_user_role() = 'customer' AND target_type IN ('shop', 'food_bank'))
      OR (public.current_user_role() = 'food_bank' AND public.is_verified_food_bank() AND target_type = 'shop')
    )
  );

DROP POLICY IF EXISTS "Reviewers or admins can update reviews" ON public.reviews;
CREATE POLICY "Reviewers or admins can update reviews"
  ON public.reviews
  FOR UPDATE
  TO authenticated
  USING (reviewer_id = auth.uid() OR public.is_admin())
  WITH CHECK (reviewer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Reviewers or admins can delete reviews" ON public.reviews;
CREATE POLICY "Reviewers or admins can delete reviews"
  ON public.reviews
  FOR DELETE
  TO authenticated
  USING (reviewer_id = auth.uid() OR public.is_admin());

NOTIFY pgrst, 'reload schema';
