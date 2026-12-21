-- Standalone rollout after 30/31. No backfill, no network or push provider.
BEGIN;

CREATE TABLE IF NOT EXISTS public.attendance_inbox (
  event_id TEXT NOT NULL REFERENCES public.terminal_attendance_events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_role TEXT NOT NULL CHECK (recipient_role IN ('student','teacher')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(event_id,user_id,recipient_role)
);
CREATE INDEX IF NOT EXISTS idx_attendance_inbox_recipient
  ON public.attendance_inbox(user_id,recipient_role,created_at DESC);

ALTER TABLE public.attendance_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.attendance_inbox FROM PUBLIC, anon, authenticated;

-- The legacy parent_id alone is not proof of an admin-verified guardian.
-- Do not populate automatically: establish each relationship after staff verification.
CREATE TABLE IF NOT EXISTS public.attendance_verified_parent_links (
  student_id TEXT PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
  parent_id TEXT NOT NULL REFERENCES public.parents(id) ON DELETE CASCADE,
  school_id TEXT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.attendance_verified_parent_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.attendance_verified_parent_links FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.capture_attendance_inbox()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status NOT IN ('present','late') OR NEW.source <> 'qr' THEN
    RETURN NEW;
  END IF;
  IF NEW.person_type = 'staff' THEN
    INSERT INTO public.attendance_inbox(event_id,user_id,recipient_role)
    SELECT NEW.id, t.user_id, 'teacher'
    FROM public.teacher_profiles t JOIN public.users u ON u.id=t.user_id
    WHERE t.user_id=NEW.staff_user_id AND t.status='active' AND u.status='active'
      AND t.staff_role IN ('teacher','headmaster')
      AND (t.school_id=NEW.school_id OR (t.school_id IS NULL AND (SELECT count(*) FROM public.schools)=1))
    ON CONFLICT DO NOTHING;
  ELSIF NEW.person_type = 'student' THEN
    INSERT INTO public.attendance_inbox(event_id,user_id,recipient_role)
    SELECT NEW.id,s.user_id,'student'
    FROM public.students s JOIN public.users u ON u.id=s.user_id
    WHERE s.id=NEW.student_id AND s.status='active' AND u.status='active'
      AND (s.school_id=NEW.school_id OR (s.school_id IS NULL AND (SELECT count(*) FROM public.schools)=1))
    ON CONFLICT DO NOTHING;
    INSERT INTO public.parent_notifications (id,event_id,student_id,parent_id,channel,status,provider,payload)
    SELECT 'attendance-inapp:' || NEW.id,NEW.id,s.id,p.id,'inapp','pending','none',
      jsonb_build_object('kind','attendance_qr_v1')
    FROM public.students s JOIN public.parents p ON p.id=s.parent_id
    JOIN public.attendance_verified_parent_links v ON v.student_id=s.id AND v.parent_id=p.id AND v.school_id=NEW.school_id
    JOIN public.users u ON u.id=p.user_id
    JOIN public.scanner_settings cfg ON cfg.school_id=NEW.school_id AND cfg.notify_parents
    WHERE s.id=NEW.student_id AND s.status='active' AND u.status='active'
      AND (s.school_id=NEW.school_id OR (s.school_id IS NULL AND (SELECT count(*) FROM public.schools)=1))
    ON CONFLICT (event_id,parent_id,channel) DO NOTHING;
  END IF;
  RETURN NEW;
-- Protect pointage writes if the optional inbox encounters an unexpected error.
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'attendance inbox capture failed: %', SQLSTATE;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.capture_attendance_inbox() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS capture_attendance_inbox ON public.terminal_attendance_events;
CREATE TRIGGER capture_attendance_inbox AFTER INSERT ON public.terminal_attendance_events
  FOR EACH ROW EXECUTE FUNCTION public.capture_attendance_inbox();

-- Only the server may call this function, after authenticating a real session.
CREATE OR REPLACE FUNCTION public.read_attendance_inbox(p_user_id TEXT, p_role TEXT)
RETURNS TABLE(event_id TEXT, status TEXT, local_date DATE, scanned_at TIMESTAMPTZ, session TEXT, first_name TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT e.id AS event_id,e.status,e.local_date,e.scanned_at,e.session,NULL::TEXT AS first_name
  FROM public.attendance_inbox n
    JOIN public.terminal_attendance_events e ON e.id=n.event_id
    JOIN public.users u ON u.id=n.user_id AND u.status='active'
  WHERE n.user_id=p_user_id AND n.recipient_role=p_role
    AND (
      (p_role='student' AND EXISTS (
        SELECT 1 FROM public.students s
        WHERE s.user_id=p_user_id AND s.id=e.student_id AND s.status='active'
          AND (s.school_id=e.school_id OR (s.school_id IS NULL AND (SELECT count(*) FROM public.schools)=1))))
      OR (p_role='teacher' AND EXISTS (
        SELECT 1 FROM public.teacher_profiles t
        WHERE t.user_id=p_user_id AND e.staff_user_id=t.user_id AND t.status='active'
          AND t.staff_role IN ('teacher','headmaster')
          AND (t.school_id=e.school_id OR (t.school_id IS NULL AND (SELECT count(*) FROM public.schools)=1))))
    )
  UNION ALL
  SELECT e.id,e.status,e.local_date,e.scanned_at,e.session,su.first_name
  FROM public.parent_notifications n
    JOIN public.parents p ON p.id=n.parent_id AND p.user_id=p_user_id
    JOIN public.users pu ON pu.id=p.user_id AND pu.status='active'
    JOIN public.students s ON s.id=n.student_id AND s.parent_id=p.id AND s.status='active'
    JOIN public.users su ON su.id=s.user_id
    JOIN public.terminal_attendance_events e ON e.id=n.event_id AND e.student_id=s.id
    JOIN public.attendance_verified_parent_links v ON v.student_id=s.id AND v.parent_id=p.id AND v.school_id=e.school_id
    JOIN public.scanner_settings cfg ON cfg.school_id=e.school_id AND cfg.notify_parents
  WHERE p_role='parent' AND n.channel='inapp' AND n.payload->>'kind'='attendance_qr_v1'
    AND n.created_at >= v.verified_at
    AND (s.school_id=e.school_id OR (s.school_id IS NULL AND (SELECT count(*) FROM public.schools)=1))
  ORDER BY scanned_at DESC, event_id DESC
  LIMIT 20
$$;
REVOKE ALL ON FUNCTION public.read_attendance_inbox(TEXT,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_attendance_inbox(TEXT,TEXT) TO service_role;

COMMIT;
