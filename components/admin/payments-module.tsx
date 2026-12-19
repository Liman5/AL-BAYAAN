'use client';

import React, { useState, useEffect } from 'react';
import { Wallet, TrendingUp, UserPlus, CreditCard, Save, Loader2 } from 'lucide-react';
import { getCurrentAcademicYear } from '@/lib/schoolData';
import { getSessionHeaders } from '@/services/auth.service';


interface ProposedDeduction {
  periodStart: string;
  periodEnd: string;
  absenceCount: number;
  amount: number;
  approvalState: 'pending' | 'overlap';
}

interface ApprovedDeduction {
  period_start: string;
  period_end: string;
  absence_count: number;
  amount_fcfa: number;
  approved_at: string;
}

const fcfa = (amount: number) => new Intl.NumberFormat('fr-FR').format(amount) + ' FCFA';
const initialMonth = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Africa/Lome', year: 'numeric', month: '2-digit',
}).format(new Date());

async function adminPayments(params?: URLSearchParams, body?: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch('/api/admin/payments' + (params ? '?' + params : ''), {
    method: body ? 'POST' : 'GET', signal, cache: 'no-store',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...await getSessionHeaders() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok || !result.success) return { success: false, message: result.message || 'Opération impossible.' };
  return result;
}

async function fetchAdminPayments() {
  const result = await adminPayments();
  if (!result.success) throw new Error(result.message);
  return result.data;
}

const saveAdminPayment = (body: Record<string, unknown>) => adminPayments(undefined, body);

function TeacherDeductions({ teachers, yearId, onApproved }: {
  teachers: Array<{ id: string; name: string }>;
  yearId: string;
  onApproved: () => Promise<void>;
}) {
  const [teacherId, setTeacherId] = useState('');
  const [month, setMonth] = useState(initialMonth);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<{
    pending: ProposedDeduction[]; approved: ApprovedDeduction[]; remaining: number;
  } | null>(null);

  useEffect(() => {
    setPreview(null);
    if (!teacherId || !month || !yearId) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    const query = new URLSearchParams({ view: 'deductions', teacherId, month, yearId });
    void adminPayments(query, undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (!result.success) setMessage(result.message);
      else setPreview(result.data);
    }).catch(() => {
      if (!controller.signal.aborted) setMessage('Impossible de charger les retenues.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [teacherId, month, yearId, refresh]);

  const approve = async (deduction: ProposedDeduction) => {
    const teacher = teachers.find(t => t.id === teacherId);
    if (!teacher || !preview || busy || deduction.approvalState !== 'pending' || preview.remaining < deduction.amount) return;
    if (!window.confirm('Valider une retenue de ' + fcfa(deduction.amount) + ' pour ' + teacher.name +
      ' (' + deduction.absenceCount + ' absences confirmées) ? Le solde à verser diminuera ; les paiements passés resteront inchangés.')) return;
    setMessage('');
    setBusy(true);
    try {
      const result = await saveAdminPayment({
        action: 'approve_teacher_deduction', teacherId, yearId, amount: deduction.amount,
        periodStart: deduction.periodStart, periodEnd: deduction.periodEnd, absenceCount: deduction.absenceCount,
      });
      setMessage(result.success ? 'Retenue validée. Aucun versement n’a été effectué.' : result.message);
      if (result.success) await onApproved();
    } catch {
      setMessage('Résultat indisponible. Rechargez les retenues pour vérifier avant de réessayer.');
    } finally {
      setBusy(false);
      setRefresh(v => v + 1);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h3 className="text-lg font-bold text-slate-900">Retenues pour absences confirmées</h3>
        <p className="mt-1 text-sm text-slate-600">Une retenue validée réduit le solde annuel à verser. Aucun scan manquant ne déclenche de retenue.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium text-slate-700">Enseignant
          <select value={teacherId} disabled={busy} onChange={e => { setMessage(''); setPreview(null); setTeacherId(e.target.value); }}
            className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2">
            <option value="">Choisir un enseignant</option>
            {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">Mois du relevé
          <input type="month" value={month} disabled={busy} onChange={e => { setMessage(''); setPreview(null); setMonth(e.target.value); }}
            className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2" />
        </label>
      </div>
      {message && <p role="status" className="text-sm font-medium text-slate-700">{message}</p>}
      {loading && <p role="status" className="text-sm text-slate-500">Chargement des retenues…</p>}
      {preview && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Solde avant nouvelle retenue : {fcfa(preview.remaining)}</p>
          {!preview.pending.length && !preview.approved.length && <p className="text-sm text-slate-500">Aucune retenue pour ce mois.</p>}
          {preview.pending.map(d => (
            <div key={d.periodStart + d.periodEnd} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm">
              <span>Du {d.periodStart} au {d.periodEnd} · {d.absenceCount} absences · {fcfa(d.amount)}</span>
              {d.approvalState === 'overlap' ? <span>Chevauche une retenue validée</span> : preview.remaining < d.amount ? <span>Solde insuffisant</span> :
                <button type="button" disabled={busy} onClick={() => void approve(d)}
                  className="rounded-lg bg-amber-700 px-3 py-2 font-semibold text-white disabled:opacity-50">Valider la retenue</button>}
            </div>
          ))}
          {preview.approved.map(d => (
            <div key={d.period_start + d.period_end} className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
              Validée · Du {d.period_start} au {d.period_end} · {d.absence_count} absences · {fcfa(d.amount_fcfa)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
interface PaymentsModuleProps {
  studentNames: Array<{ id: string; name: string; matricule: string; className: string }>;
  teacherNames: Array<{ id: string; name: string }>;
}

export default function PaymentsModule({ studentNames, teacherNames }: PaymentsModuleProps) {
  const [activeTab, setActiveTab] = useState<'students' | 'teachers'>('students');
  const academicYear = getCurrentAcademicYear();
  const [loading, setLoading] = useState(true);
  const [yearId, setYearId] = useState('');
  const [yearName, setYearName] = useState('');
  const [migrationReady, setMigrationReady] = useState(true);
  const [loadError, setLoadError] = useState('');
  const teacherSaveLock = React.useRef(false);

  // États des paiements élèves — chargés depuis la BASE via l'API
  const [studentPayments, setStudentPayments] = useState<any[]>([]);
  const [studentPaymentForm, setStudentPaymentForm] = useState({ studentId: '', amount: '', method: 'cash', reference: '' });

  // États des paiements enseignants — depuis la BASE
  const [teacherPayments, setTeacherPayments] = useState<any[]>([]);
  const [teacherPaymentForm, setTeacherPaymentForm] = useState({ teacherId: '', amount: '', method: 'transfer', reference: '', period: '' });

  useEffect(() => { void reloadPayments().finally(() => setLoading(false)); }, []);

  // Statistiques calculées sur les données de la base
  const studentStats = {
    totalExpected: studentPayments.reduce((a: number, p: any) => a + p.totalAmount, 0),
    totalCollected: studentPayments.reduce((a: number, p: any) => a + p.paidAmount, 0),
    totalRemaining: studentPayments.reduce((a: number, p: any) => a + (p.totalAmount - p.paidAmount), 0),
    fullyPaid: studentPayments.filter((p: any) => p.status === 'paid').length,
    partiallyPaid: studentPayments.filter((p: any) => p.status === 'partial').length,
    unpaid: studentPayments.filter((p: any) => p.status === 'unpaid').length,
  };
  const teacherStats = {
    totalExpected: teacherPayments.reduce((a: number, p: any) => a + p.expectedSalary, 0),
    totalPaid: teacherPayments.reduce((a: number, p: any) => a + p.paidAmount, 0),
    totalRemaining: teacherPayments.reduce((a: number, p: any) => a + Math.max(0, p.expectedSalary - p.paidAmount - p.deductionAmount), 0),
    paid: teacherPayments.filter((p: any) => p.status === 'paid').length,
    totalTeachers: teacherPayments.length,
  };

  // Recharger les paiements depuis la base
  async function reloadPayments() {
    try {
      const data = await fetchAdminPayments();
      setYearId(data.yearId);
      setYearName(data.yearName);
      setMigrationReady(data.migrationReady !== false);
      setLoadError('');
      const students = (data.studentPayments || []).map((sp: any) => ({
        id: sp.id,
        studentId: sp.student_id,
        studentName: `${sp.students?.users?.first_name || ''} ${sp.students?.users?.last_name || ''}`.trim() || sp.students?.matricule || 'Élève',
        matricule: sp.students?.matricule || '',
        className: '',
        totalAmount: sp.total_amount || 0,
        paidAmount: sp.paid_amount || 0,
        status: sp.status || 'unpaid',
      }));
      const teachers = (data.teacherPayments || []).map((tp: any) => ({
        id: tp.id,
        teacherId: tp.teacher_id,
        teacherName: `${tp.teacher_profiles?.users?.first_name || ''} ${tp.teacher_profiles?.users?.last_name || ''}`.trim() || 'Enseignant',
          expectedSalary: Number(tp.expected_salary) || 0,
          deductionAmount: Number(tp.deductionAmount) || 0,
        paidAmount: tp.paid_amount || 0,
        status: tp.status || 'unpaid',
      }));
      setStudentPayments(students);
      setTeacherPayments(teachers);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Impossible de charger les paiements.');
    }
  }

  // Créer un dossier de paiement élève dans la base
  async function handleInitializeStudentPayment(e: React.FormEvent) {
    e.preventDefault();
    const student = studentNames.find((s) => s.id === studentPaymentForm.studentId);
    if (!student) return;
    const totalAmount = parseFloat(studentPaymentForm.amount);
    if (isNaN(totalAmount) || totalAmount <= 0) return;

    const result = await saveAdminPayment({
      action: 'init_student',
      studentId: student.id,
      totalAmount,
    });
    if (result.success) {
      alert('✅ Dossier de paiement créé !');
      await reloadPayments();
    } else {
      alert(result.message || 'Erreur lors de la création.');
    }
    setStudentPaymentForm({ studentId: '', amount: '', method: 'espèces', reference: '' });
  }

  // Encaisser un montant élève dans la base
  async function handleRecordStudentPayment(studentId: string) {
    const payment = studentPayments.find((p) => p.studentId === studentId);
    if (!payment) return;
    const amount = prompt('Montant à payer (DA) :', '');
    if (!amount) return;
    const parsed = parseFloat(amount);
    if (isNaN(parsed) || parsed <= 0) return;
    const method = prompt('Méthode (cash/check/transfer/card) :', 'cash') || 'cash';

    const result = await saveAdminPayment({
      action: 'pay_student',
      studentId,
      amount: parsed,
      method,
    });
    if (result.success) {
      alert('✅ Paiement enregistré !');
      await reloadPayments();
    } else {
      alert(result.message || "Erreur lors de l'encaissement.");
    }
  }

  // Créer une rémunération enseignant dans la base
  async function handleInitializeTeacherPayment(e: React.FormEvent) {
    e.preventDefault();
    const teacher = teacherNames.find((t) => t.id === teacherPaymentForm.teacherId);
    if (!teacher) return;
    const salary = parseFloat(teacherPaymentForm.amount);
    if (isNaN(salary) || salary <= 0) return;

    const result = await saveAdminPayment({
      action: 'init_teacher',
      yearId,
      teacherId: teacher.id,
      totalAmount: salary,
    });
    if (result.success) {
      alert('✅ Rémunération définie !');
      await reloadPayments();
    } else {
      alert(result.message || 'Erreur lors de la création.');
    }
    setTeacherPaymentForm({ teacherId: '', amount: '', method: 'virement', reference: '', period: '' });
  }

  // Verser un montant enseignant dans la base
  async function handleRecordTeacherPayment(teacherId: string) {
    if (teacherSaveLock.current) return;
    const payment = teacherPayments.find(p => p.teacherId === teacherId);
    if (!payment) return;
    const remaining = Math.max(0, payment.expectedSalary - payment.paidAmount - payment.deductionAmount);
    const amount = prompt('Montant à enregistrer en FCFA (solde ' + fcfa(remaining) + ') :', '');
    if (!amount) return;
    const parsed = Number(amount);
    if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > remaining) {
      alert('Saisissez un montant entier inférieur ou égal au solde.');
      return;
    }
    const period = prompt('Période (ex. Décembre 2026, facultative) :', '');
    if (period === null) return;
    teacherSaveLock.current = true;
    try {
      const result = await saveAdminPayment({
        action: 'pay_teacher', teacherId, yearId, amount: parsed,
        method: 'transfer', period, reference: 'REF-' + crypto.randomUUID(),
      });
      if (result.success) {
        alert('Versement enregistré.');
        await reloadPayments();
      } else alert(result.message || 'Erreur lors de l’enregistrement.');
    } catch {
      alert('Résultat indisponible. Vérifiez le solde avant de réessayer.');
      await reloadPayments();
    } finally {
      teacherSaveLock.current = false;
    }
  }

  return (
    <div className="space-y-6">
      {loadError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{loadError}</p>}
      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setActiveTab('students')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
            activeTab === 'students'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Wallet size={16} />
          Paiements élèves
        </button>
        <button
          onClick={() => setActiveTab('teachers')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
            activeTab === 'teachers'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <TrendingUp size={16} />
          Rémunérations enseignants
        </button>
      </div>

      {/* PAIEMENTS ÉLÈVES */}
      {activeTab === 'students' && (
        <div className="space-y-6">
          {/* Statistiques */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500">Total attendu</p>
              <p className="text-lg font-bold text-slate-900">{studentStats.totalExpected.toLocaleString()} DA</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-emerald-600">Total encaissé</p>
              <p className="text-lg font-bold text-emerald-700">{studentStats.totalCollected.toLocaleString()} DA</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-red-600">Total restant</p>
              <p className="text-lg font-bold text-red-700">{studentStats.totalRemaining.toLocaleString()} DA</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-emerald-500">Payés</p>
              <p className="text-lg font-bold text-emerald-700">{studentStats.fullyPaid}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-amber-500">Partiels</p>
              <p className="text-lg font-bold text-amber-700">{studentStats.partiallyPaid}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-red-500">Non payés</p>
              <p className="text-lg font-bold text-red-700">{studentStats.unpaid}</p>
            </div>
          </div>

          {/* Formulaire initialisation */}
          <form onSubmit={handleInitializeStudentPayment} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
              <UserPlus size={18} className="text-emerald-600" />
              Créer un dossier de paiement
            </h3>
            <div className="grid gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Élève</label>
                <select
                  value={studentPaymentForm.studentId}
                  onChange={(e) => setStudentPaymentForm({ ...studentPaymentForm, studentId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="">Sélectionner...</option>
                  {studentNames.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name} ({student.className})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Montant total (DA)</label>
                <input
                  type="number"
                  min={0}
                  value={studentPaymentForm.amount}
                  onChange={(e) => setStudentPaymentForm({ ...studentPaymentForm, amount: e.target.value })}
                  placeholder="Ex: 45000"
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Méthode</label>
                <select
                  value={studentPaymentForm.method}
                  onChange={(e) => setStudentPaymentForm({ ...studentPaymentForm, method: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="cash">Espèces</option>
                  <option value="check">Chèque</option>
                  <option value="transfer">Virement</option>
                  <option value="card">Carte</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
                >
                  <Save size={16} />
                  Créer
                </button>
              </div>
            </div>
          </form>

          {/* Tableau des paiements */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
              <Wallet size={18} className="text-emerald-600" />
              Paiements élèves — {academicYear}
            </h3>
            {studentPayments.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">Aucun dossier de paiement configuré.</p>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-100">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-100">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Élève</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Classe</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Total</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Payé</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Reste</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Statut</th>
                        <th className="px-6 py-3 text-center text-xs font-semibold uppercase tracking-wider text-slate-500">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50 bg-white">
                      {studentPayments.map((payment) => {
                        const remaining = payment.totalAmount - payment.paidAmount;
                        return (
                          <tr key={payment.id}>
                            <td className="whitespace-nowrap px-6 py-3 text-sm font-semibold text-slate-900">{payment.studentName}</td>
                            <td className="whitespace-nowrap px-6 py-3 text-sm text-slate-600">{payment.className}</td>
                            <td className="whitespace-nowrap px-6 py-3 text-sm font-bold">{payment.totalAmount.toLocaleString()} DA</td>
                            <td className="whitespace-nowrap px-6 py-3 text-sm font-bold text-emerald-700">{payment.paidAmount.toLocaleString()} DA</td>
                            <td className={`whitespace-nowrap px-6 py-3 text-sm font-bold ${remaining > 0 ? 'text-red-600' : 'text-slate-600'}`}>
                              {remaining.toLocaleString()} DA
                            </td>
                            <td className="whitespace-nowrap px-6 py-3">
                              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                                payment.status === 'paid' ? 'bg-emerald-100 text-emerald-700'
                                : payment.status === 'partial' ? 'bg-amber-100 text-amber-700'
                                : 'bg-red-100 text-red-700'
                              }`}>
                                {payment.status === 'paid' ? '✅ Payé'
                                  : payment.status === 'partial' ? '⏳ Partiel'
                                  : '❌ Non payé'}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-6 py-3 text-center">
                              <button
                                onClick={() => handleRecordStudentPayment(payment.studentId)}
                                disabled={remaining <= 0}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                                  remaining > 0
                                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                    : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                }`}
                              >
                                <CreditCard size={14} />
                                Encaisser
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* RÉMUNÉRATIONS ENSEIGNANTS */}
      {activeTab === 'teachers' && (
        <div className="space-y-6">
          {/* Statistiques */}
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500">Masse salariale prévue</p>
              <p className="text-lg font-bold text-slate-900">{teacherStats.totalExpected.toLocaleString()} FCFA</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-emerald-600">Total versé</p>
              <p className="text-lg font-bold text-emerald-700">{teacherStats.totalPaid.toLocaleString()} FCFA</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-red-600">Reste à payer</p>
              <p className="text-lg font-bold text-red-700">{teacherStats.totalRemaining.toLocaleString()} FCFA</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500">Paiements effectués</p>
              <p className="text-lg font-bold text-slate-900">{teacherStats.paid} / {teacherStats.totalTeachers}</p>
            </div>
          </div>

          {/* Formulaire initialisation */}
          <form onSubmit={handleInitializeTeacherPayment} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
              <UserPlus size={18} className="text-emerald-600" />
              Définir une rémunération
            </h3>
            <div className="grid gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Enseignant</label>
                <select
                  value={teacherPaymentForm.teacherId}
                  onChange={(e) => setTeacherPaymentForm({ ...teacherPaymentForm, teacherId: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="">Sélectionner...</option>
                  {teacherNames.map((teacher) => (
                    <option key={teacher.id} value={teacher.id}>{teacher.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Salaire annuel (FCFA)</label>
                <input
                  type="number"
                  min={0}
                  value={teacherPaymentForm.amount}
                  onChange={(e) => setTeacherPaymentForm({ ...teacherPaymentForm, amount: e.target.value })}
                  placeholder="Ex: 960000"
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Méthode</label>
                <select
                  value={teacherPaymentForm.method}
                  onChange={(e) => setTeacherPaymentForm({ ...teacherPaymentForm, method: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="virement">Virement</option>
                  <option value="chèque">Chèque</option>
                  <option value="espèces">Espèces</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
                >
                  <Save size={16} />
                  Créer
                </button>
              </div>
            </div>
          </form>

          {!migrationReady && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">La migration SQL 42 doit être appliquée avant de valider une retenue ou d’enregistrer un versement.</p>}
          {yearId && migrationReady && <TeacherDeductions
            teachers={teacherPayments.map(p => ({ id: p.teacherId, name: p.teacherName }))}
            yearId={yearId} onApproved={reloadPayments} />}

          {/* Tableau rémunérations */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
              <TrendingUp size={18} className="text-emerald-600" />
              Rémunérations — {yearName || academicYear}
            </h3>
            {teacherPayments.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">Aucune rémunération configurée.</p>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-100">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-100">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Enseignant</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Brut annuel</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Retenues validées</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Payé</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Reste</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Statut</th>
                        <th className="px-6 py-3 text-center text-xs font-semibold uppercase tracking-wider text-slate-500">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50 bg-white">
                      {teacherPayments.map((payment) => {
                        const remaining = Math.max(0, payment.expectedSalary - payment.paidAmount - payment.deductionAmount);
                        return (
                          <tr key={payment.id}>
                            <td className="whitespace-nowrap px-6 py-3 text-sm font-semibold text-slate-900">{payment.teacherName}</td>
                            <td className="whitespace-nowrap px-6 py-3 text-sm font-bold">{fcfa(payment.expectedSalary)}</td>
                            <td className="whitespace-nowrap px-6 py-3 text-sm font-bold text-amber-700">{fcfa(payment.deductionAmount)}</td>
                            <td className="whitespace-nowrap px-6 py-3 text-sm font-bold text-emerald-700">{payment.paidAmount.toLocaleString()} FCFA</td>
                            <td className={`whitespace-nowrap px-6 py-3 text-sm font-bold ${remaining > 0 ? 'text-red-600' : 'text-slate-600'}`}>
                              {remaining.toLocaleString()} FCFA
                            </td>
                            <td className="whitespace-nowrap px-6 py-3">
                              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                                payment.status === 'paid' ? 'bg-emerald-100 text-emerald-700'
                                : payment.status === 'partial' ? 'bg-amber-100 text-amber-700'
                                : 'bg-red-100 text-red-700'
                              }`}>
                                {payment.status === 'paid' ? '✅ Payé'
                                  : payment.status === 'partial' ? '⏳ Partiel'
                                  : '❌ Impayé'}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-6 py-3 text-center">
                              <button
                                onClick={() => handleRecordTeacherPayment(payment.teacherId)}
                                disabled={remaining <= 0 || !migrationReady}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                                  remaining > 0
                                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                    : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                }`}
                              >
                                <CreditCard size={14} />
                                Verser
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}