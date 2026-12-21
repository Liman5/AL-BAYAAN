'use client';

import { useEffect, useState } from 'react';
import { ClipboardPenLine, LoaderCircle, Save, ChevronDown, Pencil } from 'lucide-react';
import { BULLETIN_PERIODS, DEFAULT_BULLETIN_PERIOD } from '@/lib/bulletins';
import { getSessionHeaders } from '@/services/auth.service';

const API = '/api/teacher/bulletin-grades';
const columns = [
  ['inter1', 'Interro 1'], ['inter2', 'Interro 2'], ['inter3', 'Interro 3'],
  ['dev', 'Devoir 1'], ['compo', 'Composition'],
] as const;
type Field = typeof columns[number][0];
type Grades = Partial<Record<Field, number | null>>;
type Assignment = {
  classId: string; className: string; academicYearId: string; academicYearName: string;
  subjectId: string; subjectName: string; includedInBulletin?: boolean;
};
type Student = { id: string; firstName: string; lastName: string; matricule: string; grades: Grades };
type Scale = { mode: '20' | '10' | 'custom'; custom: string };
type Change = { score: number | null; outOf: number; previous: number | null };
const periods = Object.entries(BULLETIN_PERIODS).map(([id, term]) => ({
  id, label: term.label, detail: term.documentLabel,
}));
const defaults = Object.fromEntries(columns.map(([field]) => [field, { mode: '20', custom: '' }])) as Record<Field, Scale>;
const inputClass = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2 sm:px-3 text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-60';

function parseDecimal(value: string) {
  const trimmed = value.trim();
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return NaN;
  return Number(trimmed.replace(',', '.'));
}
function denominator(scale: Scale) {
  return scale.mode === 'custom' ? parseDecimal(scale.custom) : Number(scale.mode);
}
function show(value: number) {
  return new Intl.NumberFormat('fr', { maximumFractionDigits: 2 }).format(value);
}
function normalized(score: number, max: number) {
  return Math.round((score / max) * 2000) / 100;
}
async function request(url: string, options?: RequestInit) {
  const session = await getSessionHeaders();
  if (!session.Authorization) throw new Error('Reconnectez-vous pour accéder à la saisie des notes.');
  const headers = new Headers(options?.headers);
  headers.set('Authorization', session.Authorization);
  const res = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...options, headers });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) throw new Error(
    data?.message || data?.error || (res.status === 409 ? 'Une note a changé. Rechargez le tableau avant de réessayer.' : 'La saisie des notes est momentanément indisponible.'),
  );
  return data;
}

export default function TeacherBulletinGrades() {
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [assignmentIndex, setAssignmentIndex] = useState(0);
  const [period, setPeriod] = useState<string>(DEFAULT_BULLETIN_PERIOD);
  const [editing, setEditing] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [scales, setScales] = useState(defaults);
  const [drafts, setDrafts] = useState<Record<string, Partial<Record<Field, string>>>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [loadingRows, setLoadingRows] = useState(true);
  const [listError, setListError] = useState('');
  const [rowError, setRowError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [listRefresh, setListRefresh] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const assignment = assignments?.[assignmentIndex];
  const dirty = Object.values(drafts).some(row => Object.keys(row).length > 0);

  useEffect(() => {
    const controller = new AbortController();
    request(API, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setAssignments(data.assignments); })
      .catch(error => { if (!controller.signal.aborted) setListError(error.message); });
    return () => controller.abort();
  }, [listRefresh]);

  useEffect(() => {
    if (!assignment) return;
    const controller = new AbortController();
    const query = new URLSearchParams({
      classId: assignment.classId, academicYearId: assignment.academicYearId, subjectId: assignment.subjectId, period,
    });
    request(API + '?' + query.toString(), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setStudents(data.students); setLoadingRows(false); } })
      .catch(error => { if (!controller.signal.aborted) { setRowError(error.message); setLoadingRows(false); } });
    return () => controller.abort();
  }, [assignment, period, refresh]);

  function resetRows() {
    setStudents([]);
    setLoadingRows(true);
    setRowError('');
    setSavedNotice('');
  }

  function updateDraft(id: string, field: Field, value: string) {
    setDrafts(old => ({ ...old, [id]: { ...old[id], [field]: value } }));
    setSavedNotice('');
  }

  async function save(student: Student) {
    if (saving || !assignment) return;
    setRowError('');
    const changes: Partial<Record<Field, Change>> = {};
    const draft = drafts[student.id] || {};
    for (const [field, label] of columns) {
      const value = draft[field];
      if (value === undefined) continue;
      const outOf = denominator(scales[field]);
      if (!Number.isFinite(outOf) || outOf < 0.01 || outOf > 1000) {
        setRowError(label + ' : choisissez un barème entre 0,01 et 1000.');
        return;
      }
      const score = value.trim() === '' ? null : parseDecimal(value);
      if (score !== null && (!Number.isFinite(score) || score < 0 || score > outOf)) {
        setRowError(label + ' : saisissez une note entre 0 et ' + show(outOf) + '.');
        return;
      }
      const previous = student.grades[field] ?? null;
      if ((score === null ? null : normalized(score, outOf)) !== previous) changes[field] = { score, outOf, previous };
    }
    if (Object.keys(changes).length === 0) {
      setDrafts(old => ({ ...old, [student.id]: {} }));
      setEditing(null);
      setSavedNotice('Aucune modification à enregistrer.');
      return;
    }
    setSaving(student.id);
    try {
      const result = await request(API, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId: assignment.classId, academicYearId: assignment.academicYearId,
          subjectId: assignment.subjectId, period, studentId: student.id, changes }),
      });
      setStudents(old => old.map(s => s.id === student.id ? { ...s, grades: result.grades } : s));
      setDrafts(old => ({ ...old, [student.id]: {} }));
      setEditing(null);
      setSavedNotice('Notes de ' + [student.firstName, student.lastName].filter(Boolean).join(' ') + ' enregistrées.');
    } catch (error) {
      setRowError(error instanceof Error ? error.message : 'Enregistrement impossible.');
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-5" aria-labelledby="teacher-bulletin-heading">
      <header className="mb-5 flex items-start gap-3">
        <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-800"><ClipboardPenLine size={22} aria-hidden="true" /></span>
        <div>
          <h3 className="text-lg font-bold text-slate-900" id="teacher-bulletin-heading">Notes du bulletin</h3>
          <p className="text-sm text-slate-600">Les notes de vos matières attribuées sont affichées sur 20.</p>
        </div>
      </header>
      {listError ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-red-800" role="alert">{listError}
          <button type="button" className="font-semibold underline" onClick={() => { setListError(''); setListRefresh(old => old + 1); }}>Réessayer</button>
        </div>
      ) : assignments === null ? <p className="text-sm text-slate-600" role="status">Chargement de vos matières…</p>
        : assignments.length === 0 ? <p className="text-sm text-slate-600">Aucune matière n’est attribuée à votre compte pour la saisie des bulletins.</p>
        : <>
          <div className="grid min-w-0 gap-3">
            <label className="grid min-w-0 gap-1 text-sm font-medium text-slate-800">Classe et matière
              <select className={inputClass} value={assignmentIndex} disabled={dirty || !!saving} onChange={event => {
                resetRows(); setEditing(null); setScales(defaults); setAssignmentIndex(Number(event.target.value));
              }}>
                {assignments.map((a, index) => <option key={a.classId + ':' + a.academicYearId + ':' + a.subjectId} value={index}>
                  {[a.className, a.subjectName, a.academicYearName].filter(Boolean).join(' · ')}
                </option>)}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Période du bulletin">
              {periods.map(item => <button key={item.id} type="button" aria-pressed={period === item.id}
                disabled={dirty || !!saving} className="min-h-11 rounded-xl border border-slate-200 px-2 text-sm font-semibold text-slate-700 aria-pressed:border-emerald-300 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-950 disabled:opacity-60"
                onClick={() => { if (period !== item.id) { resetRows(); setEditing(null); setScales(defaults); setPeriod(item.id); } }}>{item.label}</button>)}
            </div>
            <p className="text-xs font-medium text-slate-600">{periods.find(item => item.id === period)?.detail}</p>
          </div>

          {assignment?.includedInBulletin === false && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Matière hors bulletin officiel : les notes sont enregistrées mais n’entrent pas dans sa moyenne.</p>}
          <details className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-2.5 sm:px-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-slate-900">
              Barème de saisie <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <fieldset className="min-w-0 pb-3" disabled={dirty || !!saving} aria-label="Choix des barèmes de saisie">
            <p className="mb-3 text-xs text-slate-600">Choisissez-le avant de saisir. Il ne modifie ni les notes déjà enregistrées ni les coefficients.</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {columns.map(([field, label]) => <div key={field} className="min-w-0">
                <label className="grid gap-1 text-xs font-semibold text-slate-700">{label}
                  <select className={inputClass} value={scales[field].mode} onChange={event => {
                    const mode = event.target.value as Scale['mode'];
                    setScales(old => ({ ...old, [field]: { ...old[field], mode } }));
                  }}>
                    <option value="20">Sur 20</option><option value="10">Sur 10</option><option value="custom">Autre</option>
                  </select>
                </label>
                {scales[field].mode === 'custom' && <input className={inputClass + ' mt-1 text-xs'} inputMode="decimal"
                  aria-label={'Barème personnalisé : ' + label} placeholder="Ex. 15" value={scales[field].custom}
                  onChange={event => setScales(old => ({ ...old, [field]: { ...old[field], custom: event.target.value } }))} />}
              </div>)}
            </div>
            </fieldset>
          </details>

          {dirty && <p className="mt-3 text-xs text-slate-600">Enregistrez ou annulez les modifications en cours avant de changer de matière, de période ou de barème.</p>}
          {rowError && <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-red-800" role="alert">{rowError}
            <button type="button" disabled={!!saving} className="font-semibold underline" onClick={() => { resetRows(); setRefresh(x => x + 1); }}>{dirty ? 'Relire les notes sans perdre la saisie' : 'Recharger le tableau'}</button>
          </div>}
          {savedNotice && <p className="mt-3 text-sm font-medium text-emerald-800" role="status">{savedNotice}</p>}

          {loadingRows ? <p className="py-4 text-sm text-slate-600" role="status">Chargement des élèves…</p>
            : !students.length && !rowError ? <p className="py-4 text-sm text-slate-600">Aucun élève inscrit dans cette classe.</p>
            : <div className="mt-4 space-y-3">
              {students.length > 0 && !students.some(student => columns.some(([field]) => student.grades[field] != null)) &&
                <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Aucune note enregistrée pour cette classe, cette matière et cette période.</p>}
              {students.map(student => {
                const name = [student.firstName, student.lastName].filter(Boolean).join(' ') || student.matricule;
                const row = drafts[student.id] || {};
                const modified = Object.keys(row).length > 0;
                return <form key={student.id} className="min-w-0 rounded-xl border border-slate-200 p-2.5 sm:p-3"
                  onSubmit={event => { event.preventDefault(); void save(student); }}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="min-w-0 break-words"><p className="text-sm font-semibold text-slate-900">{name}</p>
                    <span className="text-xs text-slate-600">{student.matricule}</span></div>
                    {editing !== student.id && <button type="button" className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                      disabled={dirty || !!saving} onClick={() => { setEditing(student.id); setSavedNotice(''); }} aria-label={'Modifier les notes de ' + name}>
                      <Pencil size={14} aria-hidden="true" /> Modifier
                    </button>}
                  </div>
                  {editing !== student.id ? <dl className="grid grid-cols-5 gap-1">
                    {columns.map(([field, label]) => <div key={field} className="min-w-0 rounded-md bg-slate-50 px-0.5 py-2 text-center sm:px-2">
                      <dt className="break-words text-[10px] text-slate-600 sm:text-xs" title={label}>{field === 'compo' ? 'Compo.' : label}</dt>
                      <dd className="mt-1 break-words text-xs font-bold leading-tight text-slate-900 sm:text-sm">{student.grades[field] == null ? '—' : show(student.grades[field]!)}</dd>
                    </div>)}
                  </dl> : <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {columns.map(([field, label]) => {
                      const value = row[field];
                      const previous = student.grades[field] ?? null;
                      const outOf = denominator(scales[field]);
                      const score = value === undefined ? NaN : parseDecimal(value);
                      const validScale = Number.isFinite(outOf) && outOf >= 0.01 && outOf <= 1000;
                      const preview = validScale && Number.isFinite(score) && score >= 0 && score <= outOf
                        ? show(normalized(score, outOf)) + '/20 après enregistrement'
                        : value === '' && previous !== null ? 'Note à effacer' : '';
                      const existing = previous !== null ? show(previous) + '/20 enregistré' : 'Aucune note';
                      return <div key={field} className="min-w-0">
                        <label className="grid gap-1 text-xs font-medium text-slate-700">
                          {label} {validScale ? '(/' + show(outOf) + ')' : ''}
                          <input className={inputClass + ' text-sm'} inputMode="decimal" value={value ?? ''}
                            aria-label={name + ', ' + label + (validScale ? ' sur ' + show(outOf) : '')}
                            placeholder={previous === null ? '–' : 'Modifier'}
                            disabled={!!saving || !validScale}
                            onChange={event => updateDraft(student.id, field, event.target.value)} />
                        </label>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-600">
                          <span>{preview || existing}</span>
                          {previous !== null && value === undefined &&
                            <button type="button" className="text-slate-700 underline disabled:opacity-60" disabled={!!saving || !validScale}
                              aria-label={'Effacer : ' + name + ', ' + label} onClick={() => updateDraft(student.id, field, '')}>Effacer</button>}
                        </div>
                      </div>;
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button type="button" disabled={!!saving} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700"
                      onClick={() => { setDrafts(old => ({ ...old, [student.id]: {} })); setRowError(''); setEditing(null); }}>Annuler</button>
                    <button type="submit" disabled={!!saving || !modified} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
                      {saving === student.id ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
                      {saving === student.id ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                  </div>
                  </>}
                </form>;
              })}
            </div>}
        </>}
    </section>
  );
}
