BEGIN;

-- Audited deductions are separate from previous payments and the gross salary.
CREATE TABLE IF NOT EXISTS public.teacher_payroll_deductions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  teacher_payment_id text NOT NULL REFERENCES public.teacher_payments(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  period_end date NOT NULL,
  absence_count integer NOT NULL CHECK (absence_count > 0),
  amount_fcfa integer NOT NULL CHECK (amount_fcfa > 0),
  approved_by text NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_start <= period_end),
  UNIQUE (teacher_payment_id, period_start, period_end)
);

ALTER TABLE public.teacher_payroll_deductions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.teacher_payroll_deductions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.teacher_payroll_deductions TO service_role;

CREATE OR REPLACE FUNCTION public.approve_teacher_attendance_deduction(
  p_school text, p_actor text, p_teacher text, p_year text,
  p_start date, p_end date, p_expected_count integer, p_expected_amount integer
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_payment public.teacher_payments%ROWTYPE;
  v_allow_unassigned boolean := ((SELECT count(*) FROM public.schools) = 1
    AND EXISTS (SELECT FROM public.schools WHERE id = p_school));
  v_rule public.teacher_attendance_rules%ROWTYPE;
  v_existing public.teacher_payroll_deductions%ROWTYPE;
  v_count integer;
  v_deducted bigint;
  v_today date := (now() AT TIME ZONE 'Africa/Lome')::date;
BEGIN
  IF NOT EXISTS (
    SELECT FROM public.admins a JOIN public.users u ON u.id = a.user_id
      WHERE a.user_id = p_actor AND u.status = 'active'
      AND (a.school_id = p_school OR (a.school_id IS NULL AND v_allow_unassigned))
  ) THEN RAISE EXCEPTION 'Accès administrateur requis.' USING ERRCODE = '42501'; END IF;

  -- Lock the teacher for approval across adjacent payroll years.
  PERFORM 1 FROM public.teacher_profiles t
    WHERE t.id = p_teacher AND (t.school_id = p_school OR (t.school_id IS NULL AND v_allow_unassigned)) AND t.staff_role = 'teacher' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Enseignant introuvable.'; END IF;

  SELECT p.* INTO v_payment FROM public.teacher_payments p
    JOIN public.teacher_profiles t ON t.id = p.teacher_id AND (t.school_id = p_school OR (t.school_id IS NULL AND v_allow_unassigned))
    JOIN public.academic_years y ON y.id = p.academic_year_id
    WHERE p.teacher_id = p_teacher AND p.academic_year_id = p_year
      AND p_end BETWEEN (y.start_date AT TIME ZONE 'Africa/Lome')::date AND (y.end_date AT TIME ZONE 'Africa/Lome')::date
    FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rémunération ou période scolaire introuvable.'; END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_start > p_end OR p_end >= v_today
    OR p_expected_count IS NULL OR p_expected_amount IS NULL
  THEN RAISE EXCEPTION 'La période doit être terminée et le montant vérifié.'; END IF;

  SELECT * INTO v_existing FROM public.teacher_payroll_deductions
    WHERE teacher_payment_id = v_payment.id AND period_start = p_start AND period_end = p_end;
  IF FOUND THEN RETURN jsonb_build_object('alreadyApproved', true, 'amount', v_existing.amount_fcfa); END IF;
  IF EXISTS (
    SELECT FROM public.teacher_payroll_deductions d JOIN public.teacher_payments p ON p.id = d.teacher_payment_id
      WHERE p.teacher_id = p_teacher AND d.period_start <= p_end AND d.period_end >= p_start
  ) THEN RAISE EXCEPTION 'Une retenue a déjà été approuvée sur une période qui se chevauche.'; END IF;

  SELECT * INTO v_rule FROM public.teacher_attendance_rules
    WHERE school_id = p_school AND effective_from <= p_start
    ORDER BY effective_from DESC LIMIT 1;
  IF NOT FOUND OR NOT v_rule.enabled OR EXISTS (
    SELECT FROM public.teacher_attendance_rules r WHERE r.school_id = p_school
      AND r.effective_from > p_start AND r.effective_from <= p_end
  ) THEN
    RAISE EXCEPTION 'Aucune règle active pour cette période.';
  END IF;
  IF (v_rule.cadence = 'weekly' AND (extract(isodow FROM p_start) <> 1 OR p_end <> p_start + 6))
    OR (v_rule.cadence = 'monthly' AND
       (extract(day FROM p_start) <> 1 OR p_end <> (p_start + interval '1 month')::date - 1))
  THEN RAISE EXCEPTION 'Période incompatible avec le barème.'; END IF;

  SELECT count(*)::integer INTO v_count FROM public.teacher_attendance_marks
    WHERE school_id = p_school AND teacher_profile_id = p_teacher
      AND local_date BETWEEN p_start AND p_end AND status = 'absent';
  IF v_count < v_rule.absence_threshold OR v_count <> p_expected_count OR v_rule.amount_fcfa <> p_expected_amount THEN
    RAISE EXCEPTION 'Le dossier a changé. Rechargez la proposition avant de valider.';
  END IF;

  SELECT coalesce(sum(amount_fcfa),0) INTO v_deducted FROM public.teacher_payroll_deductions
    WHERE teacher_payment_id = v_payment.id;
  IF v_payment.status = 'paid' OR p_expected_amount > v_payment.expected_salary - v_payment.paid_amount - v_deducted THEN
    RAISE EXCEPTION 'Le solde annuel restant ne permet pas cette retenue. Les paiements déjà versés ne seront pas modifiés.';
  END IF;

  INSERT INTO public.teacher_payroll_deductions
    (teacher_payment_id, period_start, period_end, absence_count, amount_fcfa, approved_by)
    VALUES (v_payment.id, p_start, p_end, v_count, p_expected_amount, p_actor);
  IF v_payment.paid_amount >= v_payment.expected_salary - v_deducted - p_expected_amount THEN
    UPDATE public.teacher_payments SET status = 'paid', updated_at = now() WHERE id = v_payment.id;
  END IF;
  RETURN jsonb_build_object('alreadyApproved', false, 'amount', p_expected_amount);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_teacher_payroll_payment(
  p_school text, p_actor text, p_teacher text, p_year text, p_amount double precision,
  p_method text, p_reference text, p_period text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_payment public.teacher_payments%ROWTYPE;
  v_allow_unassigned boolean := ((SELECT count(*) FROM public.schools) = 1
    AND EXISTS (SELECT FROM public.schools WHERE id = p_school));
  v_deducted bigint;
  v_paid double precision;
  v_status public.payment_status;
  v_existing public.payment_transactions%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT FROM public.admins a JOIN public.users u ON u.id = a.user_id
      WHERE a.user_id = p_actor AND u.status = 'active'
      AND (a.school_id = p_school OR (a.school_id IS NULL AND v_allow_unassigned))
  ) THEN RAISE EXCEPTION 'Accès administrateur requis.' USING ERRCODE = '42501'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000000 OR trunc(p_amount) <> p_amount
    OR p_method IS NULL OR p_method NOT IN ('cash','check','transfer','card')
    OR p_reference IS NULL OR char_length(p_reference) NOT BETWEEN 1 AND 120
    OR char_length(coalesce(p_period,'')) > 120
  THEN RAISE EXCEPTION 'Paiement invalide.'; END IF;

  SELECT p.* INTO v_payment FROM public.teacher_payments p
    JOIN public.teacher_profiles t ON t.id = p.teacher_id AND (t.school_id = p_school OR (t.school_id IS NULL AND v_allow_unassigned))
    WHERE p.teacher_id = p_teacher AND p.academic_year_id = p_year
    FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rémunération introuvable.'; END IF;

  SELECT * INTO v_existing FROM public.payment_transactions WHERE reference = p_reference;
  IF FOUND THEN
    IF v_existing.teacher_payment_id = v_payment.id AND v_existing.amount = p_amount
      AND v_existing.method::text = p_method AND v_existing.period IS NOT DISTINCT FROM p_period
    THEN RETURN jsonb_build_object('alreadyRecorded', true); END IF;
    RAISE EXCEPTION 'Référence de paiement déjà utilisée.';
  END IF;
  SELECT coalesce(sum(amount_fcfa),0) INTO v_deducted FROM public.teacher_payroll_deductions
    WHERE teacher_payment_id = v_payment.id;
  v_paid := v_payment.paid_amount + p_amount;
  IF v_paid > v_payment.expected_salary - v_deducted THEN
    RAISE EXCEPTION 'Montant supérieur au solde après retenues validées.';
  END IF;
  IF v_paid >= v_payment.expected_salary - v_deducted THEN v_status := 'paid'; ELSE v_status := 'partial'; END IF;
  INSERT INTO public.payment_transactions (id, amount, reference, method, period, teacher_payment_id)
    VALUES ('tx-' || pg_catalog.gen_random_uuid()::text, p_amount, p_reference, p_method::public.payment_method, p_period, v_payment.id);
  UPDATE public.teacher_payments SET paid_amount = v_paid, status = v_status, updated_at = now() WHERE id = v_payment.id;
  RETURN jsonb_build_object('alreadyRecorded', false);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_teacher_attendance_deduction(text,text,text,text,date,date,integer,integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_teacher_payroll_payment(text,text,text,text,double precision,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_teacher_attendance_deduction(text,text,text,text,date,date,integer,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_teacher_payroll_payment(text,text,text,text,double precision,text,text,text) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
