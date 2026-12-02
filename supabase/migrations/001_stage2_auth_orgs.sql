-- ============================================================================
-- FreshLoop Stage 2 Migration: Auth Profiles, Shops, Shop Members, Food Banks
-- Run this entire script inside Supabase Dashboard -> SQL Editor -> New Query.
-- ============================================================================

-- 1. Helper trigger function to keep updated_at timestamps current
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. PROFILES TABLE (linked 1-to-1 with Supabase auth.users)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  phone text,
  area text,
  role text NOT NULL DEFAULT 'customer'
    CHECK (role IN ('shopkeeper', 'customer', 'food_bank', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. SHOPS & SHOP MEMBERS (Shop-owned architecture for multi-staff support)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  area text NOT NULL CHECK (char_length(trim(area)) >= 2),
  address text NOT NULL CHECK (char_length(trim(address)) >= 4),
  phone text NOT NULL CHECK (char_length(trim(phone)) >= 6),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'under_review', 'suspended')),
  critical_threshold_days integer NOT NULL DEFAULT 2
    CHECK (critical_threshold_days >= 0 AND critical_threshold_days <= 30),
  warning_threshold_days integer NOT NULL DEFAULT 5
    CHECK (warning_threshold_days >= critical_threshold_days AND warning_threshold_days <= 60),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_shops_updated_at ON public.shops;
CREATE TRIGGER trg_shops_updated_at
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.shop_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  member_role text NOT NULL DEFAULT 'staff'
    CHECK (member_role IN ('owner', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, user_id)
);

-- ============================================================================
-- 4. FOOD BANKS (Manual admin verification, pending by default)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.food_banks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  organization_name text NOT NULL CHECK (char_length(trim(organization_name)) >= 2),
  registration_number text,
  contact_person text NOT NULL CHECK (char_length(trim(contact_person)) >= 2),
  phone text NOT NULL CHECK (char_length(trim(phone)) >= 6),
  area text NOT NULL CHECK (char_length(trim(area)) >= 2),
  address text NOT NULL CHECK (char_length(trim(address)) >= 4),
  verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  rejection_reason text,
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_food_banks_updated_at ON public.food_banks;
CREATE TRIGGER trg_food_banks_updated_at
  BEFORE UPDATE ON public.food_banks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 5. SECURITY DEFINER HELPER FUNCTIONS (Prevent infinite RLS recursion)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_shop_member(target_shop_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.shop_members
    WHERE shop_id = target_shop_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_shop_owner(target_shop_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.shop_members
    WHERE shop_id = target_shop_id
      AND user_id = auth.uid()
      AND member_role = 'owner'
  );
$$;

-- ============================================================================
-- 6. SECURITY TRIGGERS (Signup blocking, anti-escalation, auto-owner)
-- ============================================================================

-- Automatically create a profile row when a user signs up via Supabase Auth.
-- Strictly blocks 'admin' from being assigned during public registration.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  requested_role text;
BEGIN
  requested_role := COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'role'), ''), 'customer');

  IF requested_role = 'admin' THEN
    RAISE EXCEPTION 'Admin role cannot be assigned during public signup.';
  END IF;

  IF requested_role NOT IN ('shopkeeper', 'customer', 'food_bank') THEN
    requested_role := 'customer';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, phone, area, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'phone'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'area'), ''),
    requested_role
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Prevent logged-in users from changing their own role via API calls.
-- Allows direct SQL Editor admin promotion where auth.uid() is NULL.
CREATE OR REPLACE FUNCTION public.prevent_profile_role_self_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only an administrator can change user roles.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_self_escalation();

-- Automatically register the shop creator as 'owner' in shop_members.
CREATE OR REPLACE FUNCTION public.auto_add_shop_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.shop_members (shop_id, user_id, member_role)
  VALUES (NEW.id, NEW.created_by, 'owner')
  ON CONFLICT (shop_id, user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_add_shop_owner ON public.shops;
CREATE TRIGGER trg_auto_add_shop_owner
  AFTER INSERT ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_add_shop_owner();

-- Only admins can change shop moderation status (active / under_review / suspended).
CREATE OR REPLACE FUNCTION public.protect_shop_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only an administrator can change shop moderation status.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_shop_status ON public.shops;
CREATE TRIGGER trg_protect_shop_status
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_shop_status();

-- Only admins can change food bank verification fields.
CREATE OR REPLACE FUNCTION public.protect_food_bank_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (
    NEW.verification_status IS DISTINCT FROM OLD.verification_status
    OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
    OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
    OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
  ) THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only an administrator can verify or reject a food bank.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_food_bank_verification ON public.food_banks;
CREATE TRIGGER trg_protect_food_bank_verification
  BEFORE UPDATE ON public.food_banks
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_food_bank_verification();

-- ============================================================================
-- 7. SCHEMA & TABLE GRANTS (Least-privilege access; RLS filters the rows)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.shops TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_members TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.food_banks TO authenticated;

GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_shop_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_shop_owner(uuid) TO authenticated;

-- ============================================================================
-- 8. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_banks ENABLE ROW LEVEL SECURITY;

-- PROFILES POLICIES
DROP POLICY IF EXISTS "Users view own profile or admin views all" ON public.profiles;
CREATE POLICY "Users view own profile or admin views all"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Users update own profile without changing role" ON public.profiles;
CREATE POLICY "Users update own profile without changing role"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (auth.uid() = id AND role = public.current_user_role())
  );

-- SHOPS POLICIES
DROP POLICY IF EXISTS "Active shops visible to authenticated users or members or admins" ON public.shops;
CREATE POLICY "Active shops visible to authenticated users or members or admins"
  ON public.shops FOR SELECT
  TO authenticated
  USING (
    status = 'active'
    OR public.is_shop_member(id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "Shopkeepers can create a shop" ON public.shops;
CREATE POLICY "Shopkeepers can create a shop"
  ON public.shops FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.current_user_role() = 'shopkeeper'
    AND status = 'active'
  );

DROP POLICY IF EXISTS "Shop members or admins can update shop" ON public.shops;
CREATE POLICY "Shop members or admins can update shop"
  ON public.shops FOR UPDATE
  TO authenticated
  USING (public.is_shop_member(id) OR public.is_admin())
  WITH CHECK (public.is_shop_member(id) OR public.is_admin());

-- SHOP MEMBERS POLICIES
DROP POLICY IF EXISTS "Shop members view membership" ON public.shop_members;
CREATE POLICY "Shop members view membership"
  ON public.shop_members FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_shop_member(shop_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "Shop owners or admins manage members" ON public.shop_members;
CREATE POLICY "Shop owners or admins manage members"
  ON public.shop_members FOR INSERT
  TO authenticated
  WITH CHECK (public.is_shop_owner(shop_id) OR public.is_admin());

DROP POLICY IF EXISTS "Shop owners or admins update members" ON public.shop_members;
CREATE POLICY "Shop owners or admins update members"
  ON public.shop_members FOR UPDATE
  TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_owner(shop_id) OR public.is_admin());

DROP POLICY IF EXISTS "Shop owners or admins remove members" ON public.shop_members;
CREATE POLICY "Shop owners or admins remove members"
  ON public.shop_members FOR DELETE
  TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_admin());

-- FOOD BANKS POLICIES
DROP POLICY IF EXISTS "View own food bank, verified food banks, or all as admin" ON public.food_banks;
CREATE POLICY "View own food bank, verified food banks, or all as admin"
  ON public.food_banks FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR verification_status = 'verified'
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "Food bank users can register as pending" ON public.food_banks;
CREATE POLICY "Food bank users can register as pending"
  ON public.food_banks FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.current_user_role() = 'food_bank'
    AND verification_status = 'pending'
    AND verified_by IS NULL
    AND verified_at IS NULL
  );

DROP POLICY IF EXISTS "Pending food banks edit own info or admin verifies" ON public.food_banks;
CREATE POLICY "Pending food banks edit own info or admin verifies"
  ON public.food_banks FOR UPDATE
  TO authenticated
  USING (
    (user_id = auth.uid() AND verification_status = 'pending')
    OR public.is_admin()
  )
  WITH CHECK (
    (user_id = auth.uid() AND verification_status = 'pending')
    OR public.is_admin()
  );
