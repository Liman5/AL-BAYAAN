'use client';
import { useEffect, useMemo, useState } from 'react';
import { Calendar, Loader2, Printer } from 'lucide-react';
import { getSessionHeaders } from '@/services/auth.service';
import { attendanceMonths, attendanceStats, type AttendanceDay, type AttendanceStatus, type AttendanceYear } from '@/lib/studentAttendanceReport';

type Report = { years: AttendanceYear[]; selected: AttendanceYear | null; days: AttendanceDay[] };
const statusText: Record<AttendanceStatus, string> = { present: 'Présent', late: 'Retard', absent: 'Absent', excused: 'Excusé' };
const statusColor: Record<AttendanceStatus, string> = {
  present: 'text-emerald-800 bg-emerald-100', late: 'text-amber-800 bg-amber-100',
  absent: 'text-red-800 bg-red-100', excused: 'text-blue-800 bg-blue-100',
};
const labelMonth = (month: string) => new Date(month + '-01T12:00:00Z').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const labelDay = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC' });
const labelRate = (value: number | null) => value === null ? '—' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value) + ' %';
const rateNote = 'Taux = jours présents (retards inclus) ÷ jours renseignés, absences excusées comprises. Les jours sans relevé ne sont pas comptés.';

function printReport(name: string, matricule: string, period: string, stats: string[][], months: string[][], dates: string[][]) {
  const page = window.open('', '_blank', 'popup,width=860,height=900');
  if (!page) return false;
  page.opener = null;
  const doc = page.document;
  doc.documentElement.lang = 'fr';
  doc.title = 'AL-BAYAAN – Relevé de présence';
  const style = doc.createElement('style');
  style.textContent = '@page{size:A4;margin:16mm}body{font:14px system-ui,sans-serif;color:#172235;margin:20px}h1{font-size:22px;margin:0 0 8px}h2{font-size:16px;margin:20px 0 8px}p{margin:8px 0}table{width:100%;border-collapse:collapse;margin:10px 0}td,th{text-align:left;padding:6px;border-bottom:1px solid #cbd5e1}thead{display:table-header-group}tr{break-inside:avoid}h2{break-after:avoid}button{padding:8px 16px;margin:12px 0}@media print{body{margin:0}button{display:none}}';
  doc.head.append(style);
  const add = (parent: HTMLElement, tag: string, text = '') => {
    const element = doc.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  const table = (title: string, columns: string[], rows: string[][]) => {
    add(doc.body, 'h2', title);
    const element = add(doc.body, 'table');
    const heading = add(add(element, 'thead'), 'tr');
    columns.forEach((column) => add(heading, 'th', column).setAttribute('scope', 'col'));
    const body = add(element, 'tbody');
    rows.forEach((columns) => {
      const row = add(body, 'tr');
      columns.forEach((column) => add(row, 'td', column));
    });
  };
  add(doc.body, 'h1', doc.title);
  add(doc.body, 'p', name + ' · Matricule : ' + matricule);
  add(doc.body, 'p', period);
  table('Synthèse', ['Indicateur', 'Résultat'], stats);
  add(doc.body, 'p', rateNote);
  if (months.length) table('Bilan par mois', ['Mois', 'Présences', 'Retards', 'Absences', 'Excusées', 'Taux'], months);
  if (dates.length) table('Historique journalier', ['Date', 'Statut', 'Source'], dates);
  else add(doc.body, 'p', 'Aucune journée renseignée pour cette période.');
  add(doc.body, 'button', 'Imprimer ou enregistrer en PDF').addEventListener('click', () => page.print());
  page.focus();
  page.requestAnimationFrame(() => page.print());
  return true;
}

export default function StudentAttendanceReport({ studentId, name, matricule, preferredYear }: {
  studentId: string; name: string; matricule: string; preferredYear: string;
}) {
  const [yearId, setYearId] = useState('');
  const [month, setMonth] = useState('');
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [printError, setPrintError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setPrintError(false);
    const query = new URLSearchParams({ studentId, preferredYear, report: 'attendance', ...(yearId && { yearId }) });
    (async () => {
      try {
        const res = await fetch('/api/admin/student-detail?' + query, {
          signal: controller.signal, headers: await getSessionHeaders(), cache: 'no-store',
        });
        const payload = await res.json();
        if (!res.ok || !payload.success) throw new Error(payload.message || 'Chargement impossible.');
        if (!controller.signal.aborted) setReport(payload.data);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Chargement impossible.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [studentId, preferredYear, yearId, reload]);

  const months = report?.selected ? attendanceMonths(report.selected) : [];
  const days = useMemo(() => (report?.days ?? []).filter((day) => !month || day.date.startsWith(month + '-')), [report, month]);
  const summary = attendanceStats(days);
  const totals = [
    ['Présences (retards inclus)', String(summary.attended)], ['Retards', String(summary.late)],
    ['Absences non excusées', String(summary.absent)], ['Absences excusées', String(summary.excused)],
    ['Jours renseignés', String(summary.total)], ['Taux de présence', labelRate(summary.rate)],
  ];
  const monthly = months.map((item) => ({
    month: item, ...attendanceStats((report?.days ?? []).filter((day) => day.date.startsWith(item + '-'))),
  }));
  const print = () => {
    if (!report?.selected || loading || error) return;
    const monthlyRows = month ? [] : monthly.map((m) => [
      labelMonth(m.month), String(m.attended), String(m.late), String(m.absent), String(m.excused), labelRate(m.rate),
    ]);
    setPrintError(!printReport(name, matricule,
      month ? labelMonth(month) + ' · ' + report.selected.name : 'Année scolaire ' + report.selected.name,
      totals, monthlyRows, days.map((day) => [labelDay(day.date), statusText[day.status], day.source === 'appel' ? 'Appel' : 'Scanner'])));
  };
  return <section aria-label="Relevé de présence" className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Calendar size={19} className="text-emerald-600" /> Relevé de présence</h3>
      <p className="mt-1 text-sm text-slate-600">Historique journalier et bilan imprimable de l’élève.</p></div>
      <button type="button" disabled={!report?.selected || loading || !!error} onClick={print}
        className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
        <Printer size={16} /> Imprimer le relevé
      </button>
    </div>
    {printError && <p role="alert" className="text-sm text-red-700">Autorisez la fenêtre d’impression, puis réessayez.</p>}
    {!!report?.years.length && <div className="flex flex-wrap gap-3">
      <label className="flex flex-col gap-1 text-sm font-semibold">Année scolaire
        <select className="rounded-lg border px-3 py-2" value={yearId || report.selected?.id || ''}
          onChange={(e) => { setYearId(e.target.value); setMonth(''); }}>
          {report.years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">Période
        <select className="rounded-lg border px-3 py-2" disabled={loading || !!error} value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">Toute l’année scolaire</option>
          {months.map((item) => <option key={item} value={item}>{labelMonth(item)}</option>)}
        </select>
      </label>
    </div>}
    {loading && <p role="status" className="flex items-center gap-2 text-sm text-slate-600"><Loader2 size={16} className="animate-spin" /> Chargement du relevé…</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}{' '}
      <button type="button" className="underline" onClick={() => setReload((n) => n + 1)}>Réessayer</button></p>}
    {!loading && !error && (!report?.selected ? <p className="text-sm text-slate-600">Aucune année scolaire disponible.</p> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {totals.map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-3">
          <p className="text-xl font-bold text-slate-900">{value}</p><p className="text-xs text-slate-600">{label}</p>
        </div>)}
      </div>
      <p className="text-xs leading-5 text-slate-600">{rateNote}</p>
      {!month && <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-sm">
          <caption className="pb-2 text-left font-semibold">Bilan par mois</caption>
          <thead className="bg-slate-50"><tr>{['Mois', 'Présences', 'Retards', 'Absences', 'Excusées', 'Taux'].map((label) => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}</tr></thead>
          <tbody>{monthly.map((m) => <tr key={m.month} className="border-b border-slate-100">
            <th scope="row" className="px-3 py-2"><button type="button" className="text-emerald-800 underline" onClick={() => setMonth(m.month)}>{labelMonth(m.month)}</button></th>
            {[m.attended, m.late, m.absent, m.excused, labelRate(m.rate)].map((value, i) => <td key={i} className="px-3 py-2">{value}</td>)}
          </tr>)}</tbody>
        </table>
      </div>}
      <div><h4 className="mb-2 font-semibold">Historique journalier</h4>
        {days.length > 0 ? <ul className="divide-y rounded-xl border border-slate-100">{days.map((day) =>
          <li key={day.date} className="grid grid-cols-3 items-center gap-2 px-3 py-2 text-sm">
            <span>{labelDay(day.date)}</span><span className="text-slate-600">{day.source === 'appel' ? 'Appel' : 'Scanner'}</span>
            <span className={'justify-self-start rounded-full px-2 py-1 text-xs font-semibold ' + statusColor[day.status]}>{statusText[day.status]}</span>
          </li>)}</ul> : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Aucune journée renseignée pour cette période.</p>}
      </div>
    </>)}
  </section>;
}
