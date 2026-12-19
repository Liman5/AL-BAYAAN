-- Horaires indépendants par session, sans modification des pointages existants.
-- NULL conserve la configuration historique jusqu'au premier enregistrement.
ALTER TABLE public.scanner_settings
  ADD COLUMN IF NOT EXISTS session_schedules jsonb
  CONSTRAINT scanner_settings_session_schedules_object
  CHECK (session_schedules IS NULL OR jsonb_typeof(session_schedules) = 'object');
