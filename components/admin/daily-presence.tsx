'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, Loader2, RefreshCw, Users } from 'lucide-react';

// ============================================================
// AL-BAYAAN — Présences du jour (tableau de bord administration)
//
// Affiche, pour la date du jour, les pointages remontés par les
// terminaux : élèves ET personnel, avec les noms.
// Source : GET /api/admin/presence (lecture seule).
// ============================================================

interface PresenceEvent {
  id: string;
  studentId: string | null;
  matricule: string;
  firstName: string;
  lastName: string;
  className: string;
  scannedAt: string;
  session: string;
  status: string;
  personType: 'student' | 'staff';
}

interface PresenceResponse {
  date: string;
  events: PresenceEvent[];
  counts: { total: number; present: number; late: number };
}

function timeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export default function DailyPresencePanel({ date }: { date?: string }) {
  const [data, setData] = useState<PresenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const target = date ? `?date=${encodeURIComponent(date)}` : '';
      const response = await fetch(`/api/admin/presence${target}`, { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        setError(payload?.message || 'Chargement impossible.');
        setData(null);
        return;
      }
      setData(payload.data as PresenceResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau.');
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  const students = useMemo(
    () => (data?.events || []).filter((event) => event.personType !== 'staff'),
    [data],
  );
  const staff = useMemo(
    () => (data?.events || []).filter((event) => event.personType === 'staff'),
    [data],
  );

  const renderList = (events: PresenceEvent[], emptyLabel: string) => {
    if (events.length === 0) {
      return <p className="px-3 py-6 text-center text-xs text-slate-500">{emptyLabel}</p>;
    }
    return (
      <ul className="divide-y divide-slate-100">
        {events.map((event) => (
          <li key={event.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-800">
                {`${event.firstName} ${event.lastName}`.trim() || event.matricule}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {event.personType === 'staff' ? 'Personnel' : event.className || 'Sans classe'}
                {event.matricule ? ` · ${event.matricule}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-[11px] text-slate-500">{timeLabel(event.scannedAt)}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  event.status === 'present'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                {event.status === 'present' ? 'Présent' : 'Retard'}
              </span>
            </div>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Users size={16} className="text-emerald-700" />
          Présences du jour
          {data?.date && (
            <span className="text-xs font-medium text-slate-500">
              {new Date(`${data.date}T00:00:00`).toLocaleDateString('fr-FR', {
                weekday: 'long',
                day: '2-digit',
                month: 'long',
              })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <CheckCircle2 size={13} /> {data?.counts.present ?? 0} présents
          </span>
          <span className="inline-flex items-center gap-1 text-amber-700">
            <Clock3 size={13} /> {data?.counts.late ?? 0} retards
          </span>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="rounded-lg border border-slate-300 p-1.5 text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50"
            aria-label="Actualiser"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
          <Loader2 size={15} className="animate-spin" /> Chargement…
        </div>
      ) : error ? (
        <p className="px-4 py-6 text-sm text-rose-700">{error}</p>
      ) : (
        <div className="grid gap-0 sm:grid-cols-2 sm:divide-x sm:divide-slate-100">
          <div>
            <p className="bg-slate-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Élèves présents ({students.length})
            </p>
            <div className="max-h-64 overflow-y-auto">
              {renderList(students, 'Aucun pointage élève aujourd’hui.')}
            </div>
          </div>
          <div>
            <p className="bg-slate-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Personnel présent ({staff.length})
            </p>
            <div className="max-h-64 overflow-y-auto">
              {renderList(staff, 'Aucun pointage du personnel aujourd’hui.')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

