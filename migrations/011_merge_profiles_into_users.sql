-- Store authentication and profile data in one users row. The profiles view
-- keeps existing deployments working without duplicating any account data.
ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS school TEXT NOT NULL DEFAULT '';

ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS is_student BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS avatar_url TEXT;

DO $$
DECLARE
  dependency RECORD;
  replacement TEXT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'profiles' AND c.relkind = 'r'
  ) THEN
    -- Block concurrent account edits until the copy and FK changes commit.
    LOCK TABLE public.users, public.profiles IN ACCESS EXCLUSIVE MODE;
    DROP TRIGGER IF EXISTS trigger_sync_user_to_profile ON public.users;
    DROP TRIGGER IF EXISTS trigger_sync_profile_to_user ON public.profiles;

    -- Profiles were the application's source of these fields. Never overwrite
    -- credentials, IDs, or account timestamps while merging their values.
    UPDATE public.users u SET
      full_name = p.full_name,
      role = p.role,
      phone = p.phone,
      school = p.school,
      is_student = p.is_student,
      avatar_url = p.avatar_url
    FROM public.profiles p WHERE p.id = u.id;

    -- Preserve each FK's columns, delete/update actions and deferrability.
    FOR dependency IN
      SELECT conrelid::regclass AS relation, conname,
        pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE contype = 'f' AND confrelid = 'public.profiles'::regclass
    LOOP
      replacement := replace(replace(dependency.definition,
        'REFERENCES public.profiles(', 'REFERENCES public.users('),
        'REFERENCES profiles(', 'REFERENCES public.users(');
      IF replacement = dependency.definition THEN
        RAISE EXCEPTION 'Unable to retarget foreign key %', dependency.conname;
      END IF;
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', dependency.relation, dependency.conname);
      EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', dependency.relation, dependency.conname, replacement);
    END LOOP;

    -- No CASCADE: unexpected dependencies abort the migration atomically.
    DROP TABLE public.profiles;
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.sync_user_to_profile ();

DROP FUNCTION IF EXISTS public.sync_profile_to_user ();

CREATE INDEX IF NOT EXISTS idx_users_students ON public.users (full_name)
WHERE
  role = 'student';

CREATE OR REPLACE FUNCTION public.set_user_updated_at () RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_user_updated_at ON public.users;

CREATE TRIGGER trigger_user_updated_at
BEFORE UPDATE ON public.users FOR EACH ROW
EXECUTE FUNCTION public.set_user_updated_at ();

-- Safe, automatically updatable legacy projection. Passwords and emails are
-- deliberately excluded, matching the former profiles table's public fields.
CREATE OR REPLACE VIEW public.profiles AS
SELECT
  id,
  full_name,
  role,
  phone,
  created_at,
  school,
  is_student,
  avatar_url
FROM
  public.users;

-- Older signup handlers insert users first, then profiles. Translate that
-- second insert into an update of the already-created account, not a new row.
CREATE OR REPLACE FUNCTION public.insert_legacy_profile () RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.users u SET
    full_name = COALESCE(NEW.full_name, u.full_name),
    role = COALESCE(NEW.role, u.role),
    phone = COALESCE(NEW.phone, u.phone),
    school = COALESCE(NEW.school, u.school),
    is_student = COALESCE(NEW.is_student, false),
    avatar_url = COALESCE(NEW.avatar_url, u.avatar_url)
  WHERE u.id = NEW.id
  RETURNING u.id, u.full_name, u.role, u.phone, u.created_at,
    u.school, u.is_student, u.avatar_url INTO NEW;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An account must exist before creating its profile'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_insert_legacy_profile ON public.profiles;

CREATE TRIGGER trigger_insert_legacy_profile
INSTEAD OF INSERT ON public.profiles FOR EACH ROW
EXECUTE FUNCTION public.insert_legacy_profile ();
