-- Additive; no personal data or backfill.
BEGIN;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS birth_place TEXT;
COMMIT;
