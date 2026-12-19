BEGIN;

CREATE TABLE IF NOT EXISTS public.teacher_attendance_rules (
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  effective_from date NOT NULL,
  cadence text NOT NULL CHECK (cadence IN ('weekly','monthly')),
  absence_threshold integer NOT NULL CHECK (absence_threshold BETWEEN 1 AND 31),
  amount_fcfa integer NOT NULL CHECK (amount_fcfa BETWEEN 1 AND 10000000),
  enabled boolean NOT NULL DEFAULT false,
  updated_by text NOT NULL REFERENCES public.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, effective_from),
  CHECK (cadence <> 'weekly' OR absence_threshold <= 7)
);

CREATE TABLE IF NOT EXISTS public.teacher_attendance_marks (
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  teacher_profile_id text NOT NULL REFERENCES public.teacher_profiles(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('present','late','absent','excused','unrecorded')),
  note text CHECK (char_length(note) <= 300),
  updated_by text NOT NULL REFERENCES public.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, teacher_profile_id, local_date),
  CHECK (status <> 'absent' OR coalesce(char_length(btrim(note)),0) > 0)
);
CREATE INDEX IF NOT EXISTS teacher_attendance_marks_school_date
  ON public.teacher_attendance_marks(school_id, local_date);

ALTER TABLE public.teacher_attendance_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_attendance_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teacher_attendance_rules, public.teacher_attendance_marks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.teacher_attendance_rules, public.teacher_attendance_marks TO service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
