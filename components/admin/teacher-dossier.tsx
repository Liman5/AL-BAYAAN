'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarCheck2,
  Clock3,
  Loader2,
  PauseCircle,
  PlayCircle,
  QrCode,
  ShieldAlert,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { StaffCardPerson } from '@/lib/staffCards';
import TeacherAttendancePanel from '@/components/shared/teacher-attendance-panel';
import type { StaffAttendanceSummary } from '@/lib/staffAttendance';

// ============================================================
// AL-BAYAAN — Dossier d'un membre du personnel (administration)
//
// Fiche complète : identité + carte d'identité, présence
// (aujourd'hui / année scolaire / derniers pointages), paiements
// de l'année, état du QR. Les actions de suspension / suppression
// ne sont proposées qu'au super administrateur.
// ============================================================

interface PaymentRow {
  id: string;
  expectedSalary: number;
  paidAmount: number;
  status: string;
  academicYearName: string | null;
  transactions: Array<{
    id: string;
    amount: number;
    date: string;
    reference: string;
    method: string;
    period: string | null;
  }>;
}

interface DossierResponse {
  person: StaffCardPerson;
  accountStatus: string;
  subjects: string[];
  specializations: string[];
  hireDate: string | null;
  attendance: StaffAttendanceSummary | null;
  payments: PaymentRow[];
  totals: { expected: number; paid: number };
  academicYearName: string | null;
  badge: { status: string; tokenPrefix: string | null; issuedAt: string | null } | null;
  canManage: boolean;
}

type Notice = { type: 'success' | 'error' | 'info'; text: string } | null;

const money = (value: number) =>
  new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Number(value) || 0) + ' F';

const dateLabel = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const timeLabel = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

const SESSION_LABELS: Record<string, string> = {
  morning: 'Matin',
  afternoon: 'Après-midi',
  evening: 'Soir',
};

export default function TeacherDossier({
  profileId,
  onBack,
  onRefresh,
}: {
  profileId: string;
  onBack: () => void;
  onRefresh?: () => void;
}) {
  const [data, setData] = useState<DossierResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `/api/admin/staff-dossier?profileId=${encodeURIComponent(profileId)}`,
        { cache: 'no-store' },
      );
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        setNotice({ type: 'error', text: payload?.message || 'Chargement impossible.' });
        setData(null);
        return;
      }
      setData(payload.data as DossierResponse);
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erreur réseau.',
      });
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (action: 'suspend' | 'reactivate' | 'delete') => {
    if (!data || busy) return;
    const name = `${data.person.firstName} ${data.person.lastName}`.trim();
    const question =
      action === 'suspend'
        ? `Suspendre ${name} ?\n\nSon compte sera suspendu et son QR révoqué : il ne pourra plus pointer.`
        : action === 'reactivate'
          ? `Réactiver ${name} ?\n\nUn nouveau QR devra être régénéré dans « Badge personnel ».`
          : `SUPPRIMER DÉFINITIVEMENT ${name} ?\n\nLe profil, le compte, le QR et ses affectations seront supprimés. Cette action est irréversible.`;
    if (!window.confirm(question)) return;

    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch('/api/admin/staff-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId, action }),
      });
      const payload = await response.json();
      setNotice({
        type: payload?.success ? 'success' : 'error',
        text: payload?.message || 'Action terminée.',
      });
      if (payload?.success) {
        if (action === 'delete') {
          onRefresh?.();
          onBack();
          return;
        }
        await load();
        onRefresh?.();
      }
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Action impossible.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
        <Loader2 size={18} className="animate-spin" />
        Chargement du dossier…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft size={16} /> Retour à la liste
        </button>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {notice?.text || 'Dossier indisponible.'}
        </div>
      </div>
    );
  }

  const { person, attendance, totals } = data;
  const remaining = Math.max(0, totals.expected - totals.paid);
  const ratio = totals.expected > 0 ? Math.min(1, totals.paid / totals.expected) : 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft size={16} /> Retour à la liste
        </button>
        <div className="flex flex-wrap gap-2">
          {data.canManage ? (
            <>
              {data.accountStatus === 'suspended' ? (
                <button
                  type="button"
                  onClick={() => void runAction('reactivate')}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <PlayCircle size={14} /> Réactiver
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void runAction('suspend')}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <PauseCircle size={14} /> Suspendre
                </button>
              )}
              <button
                type="button"
                onClick={() => void runAction('delete')}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                <Trash2 size={14} /> Supprimer
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-600">
              <ShieldAlert size={13} /> Suspension / suppression : super admin uniquement
            </span>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            notice.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer">
            <X size={15} />
          </button>
        </div>
      )}


      {/* Identité */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-4">
          {person.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={person.photoUrl}
              alt={`Photo de ${person.firstName} ${person.lastName}`}
              className="h-20 w-20 rounded-2xl object-cover ring-2 ring-emerald-200"
            />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-slate-100 text-xs text-slate-400">
              Photo
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-bold text-slate-900">
              {person.firstName} {person.lastName}
            </h3>
            <p className="text-sm text-slate-600">
              {person.idNumber || 'Numéro d’ID non attribué'} ·{' '}
              {person.profession || 'Profession non renseignée'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-semibold">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-700">
                {person.role === 'headmaster' ? 'Direction' : 'Enseignant'}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 ${
                  data.accountStatus === 'suspended'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Compte : {data.accountStatus}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                Embauché le {dateLabel(data.hireDate)}
              </span>
              {data.badge && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                    data.badge.status === 'active'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  <QrCode size={12} /> QR {data.badge.status}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="mt-4 grid gap-2 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
          <p><span className="font-semibold text-slate-500">E-mail :</span> {person.email || '—'}</p>
          <p><span className="font-semibold text-slate-500">Téléphone :</span> {person.phone || '—'}</p>
          <p><span className="font-semibold text-slate-500">Matricule :</span> {person.matricule || '—'}</p>
          <p><span className="font-semibold text-slate-500">Année :</span> {data.academicYearName || '—'}</p>
          <p className="sm:col-span-2 lg:col-span-4">
            <span className="font-semibold text-slate-500">Adresse :</span> {person.address || '—'}
          </p>
        </div>
      </div>


      {person.role === 'teacher' && <TeacherAttendancePanel mode="admin" profileId={profileId} />}

      {/* Présence */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <CalendarCheck2 size={16} className="text-emerald-700" />
            Présence aujourd’hui
          </div>
          <p
            className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold ${
              attendance?.today.status === 'present'
                ? 'bg-emerald-100 text-emerald-700'
                : attendance?.today.status === 'late'
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            {attendance?.today.status === 'present'
              ? 'Présent'
              : attendance?.today.status === 'late'
                ? 'En retard'
                : 'Non pointé'}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {attendance?.today.scannedAt
              ? `${timeLabel(attendance.today.scannedAt)} · ${
                  SESSION_LABELS[attendance.today.session || ''] || attendance.today.session
                }`
              : `Aucun scan enregistré le ${dateLabel(attendance?.today.date)}`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Clock3 size={16} className="text-emerald-700" />
              Année scolaire
            </div>
            <span className="text-[11px] text-slate-500">
              du {dateLabel(attendance?.period.from)} au {dateLabel(attendance?.period.to)}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-emerald-50 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Présences</p>
              <p className="text-xl font-bold text-emerald-800">{attendance?.year.present ?? 0}</p>
            </div>
            <div className="rounded-xl bg-amber-50 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase text-amber-700">Retards</p>
              <p className="text-xl font-bold text-amber-800">{attendance?.year.late ?? 0}</p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase text-slate-600">Total</p>
              <p className="text-xl font-bold text-slate-800">{attendance?.year.total ?? 0}</p>
            </div>
          </div>
          <div className="mt-4 max-h-52 overflow-y-auto rounded-xl border border-slate-100">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Session</th>
                  <th className="px-3 py-2">Heure</th>
                  <th className="px-3 py-2">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(attendance?.recent || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-center text-slate-400">
                      Aucun pointage enregistré pour cette période.
                    </td>
                  </tr>
                ) : (
                  attendance?.recent.map((scan) => (
                    <tr key={scan.id}>
                      <td className="px-3 py-1.5 text-slate-700">{dateLabel(scan.localDate)}</td>
                      <td className="px-3 py-1.5 text-slate-600">
                        {SESSION_LABELS[scan.session] || scan.session}
                      </td>
                      <td className="px-3 py-1.5 text-slate-600">{timeLabel(scan.scannedAt)}</td>
                      <td className="px-3 py-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            scan.status === 'present'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {scan.status === 'present' ? 'Présent' : 'Retard'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>


      {/* Paiements */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Wallet size={16} className="text-emerald-700" />
            Paiements de l’année {data.academicYearName ? `(${data.academicYearName})` : ''}
          </div>
          <span className="text-xs text-slate-500">
            Prévisionnel : {money(totals.expected)} · Perçu : {money(totals.paid)} · Reste :{' '}
            {money(remaining)}
          </span>
        </div>

        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-emerald-500"
            style={{ width: `${Math.round(ratio * 100)}%` }}
          />
        </div>

        {data.payments.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-500">
            Aucun paiement enregistré pour cette année. Les paiements se créent dans le module
            « Paiements ».
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {data.payments.map((payment) => (
              <div key={payment.id} className="rounded-xl border border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    {payment.academicYearName || data.academicYearName || 'Année en cours'}
                  </span>
                  <span className="text-slate-600">
                    {money(payment.paidAmount)} / {money(payment.expectedSalary)} ·{' '}
                    <span className="font-semibold uppercase">{payment.status}</span>
                  </span>
                </div>
                <table className="w-full text-xs">
                  <thead className="text-left text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Montant</th>
                      <th className="px-3 py-2">Moyen</th>
                      <th className="px-3 py-2">Période</th>
                      <th className="px-3 py-2">Référence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payment.transactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-3 text-center text-slate-400">
                          Aucune transaction.
                        </td>
                      </tr>
                    ) : (
                      payment.transactions.map((transaction) => (
                        <tr key={transaction.id}>
                          <td className="px-3 py-1.5 text-slate-700">{dateLabel(transaction.date)}</td>
                          <td className="px-3 py-1.5 font-semibold text-slate-800">
                            {money(transaction.amount)}
                          </td>
                          <td className="px-3 py-1.5 text-slate-600">{transaction.method}</td>
                          <td className="px-3 py-1.5 text-slate-600">{transaction.period || '—'}</td>
                          <td className="px-3 py-1.5 font-mono text-[10px] text-slate-500">
                            {transaction.reference}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

