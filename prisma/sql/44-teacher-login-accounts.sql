
CREATE TABLE IF NOT EXISTS public.teacher_login_accounts (
  teacher_id text PRIMARY KEY REFERENCES public.teacher_profiles(id) ON DELETE CASCADE,
  auth_user_id uuid UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE,
  phone text UNIQUE,
  setup_expires_at timestamptz,
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
ALTER TABLE public.teacher_login_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teacher_login_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_login_accounts TO service_role;

-- Les modifications du profil passent par les routes serveur vérifiées.
DROP POLICY IF EXISTS teacher_update_own ON public.teacher_profiles;
