'use client';

import { useMemo, useRef, useState } from 'react';
import { Eye, FileText, Printer } from 'lucide-react';
import { BULLETIN_PERIODS } from '@/lib/bulletins';

// ============================================================
// AL-BAYAAN — Bulletin officiel en LECTURE SEULE (enseignant)
//
// L'enseignant peut consulter — sans rien saisir — le bulletin
// officiel du 1er trimestre des élèves de SES classes :
//   * un élève (une page) ou toute la classe (une page par élève) ;
//   * impression / export PDF A4 identique au modèle officiel.
//
// L'accès est vérifié côté serveur par /api/bulletins/render
// (l'enseignant ne peut ouvrir qu'une classe qui lui est affectée).
// ============================================================

interface TeacherClassOption {
  id: string;
  name: string;
}

interface TeacherStudentOption {
  id: string;
  matricule?: string | null;
  classId?: string | null;
  firstName?: string;
  lastName?: string;
  name?: string;
  users?: { first_name?: string; last_name?: string };
}

interface BulletinReadonlyProps {
  classes: TeacherClassOption[];
  students: TeacherStudentOption[];
}

function studentDisplayName(student: TeacherStudentOption): string {
  const parts = [
    student.users?.last_name || student.lastName || '',
    student.users?.first_name || student.firstName || '',
  ]
    .join(' ')
    .trim();
  return parts || student.name || student.matricule || student.id;
}

export default function BulletinReadonly({ classes, students }: BulletinReadonlyProps) {
  const firstClassId = classes[0]?.id || '';
  const [classId, setClassId] = useState(firstClassId);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ url: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const effectiveClassId = classId || firstClassId;

  const classStudents = useMemo(
    () => students.filter((student) => !effectiveClassId || student.classId === effectiveClassId),
    [students, effectiveClassId],
  );

  const toggleStudent = (studentId: string) => {
    setSelectedIds((current) =>
      current.includes(studentId)
        ? current.filter((id) => id !== studentId)
        : [...current, studentId],
    );
    setPreview(null);
  };

  const toggleAll = () => {
    setSelectedIds((current) =>
      current.length === classStudents.length ? [] : classStudents.map((student) => student.id),
    );
    setPreview(null);
  };

  const openPreview = (mode: 'selection' | 'class') => {
    setError(null);
    if (!effectiveClassId) {
      setError('Aucune classe ne vous est affectée pour le moment.');
      return;
    }
    if (mode === 'selection' && selectedIds.length === 0) {
      setError('Sélectionnez au moins un élève, ou utilisez « Toute la classe ».');
      return;
    }
    const params = new URLSearchParams({ classId: effectiveClassId, period: 'semestre1' });
    if (mode === 'selection') {
      params.set('studentIds', selectedIds.join(','));
      setPreview({
        url: `/api/bulletins/render?${params.toString()}`,
        label: `bulletin(s) de ${selectedIds.length} élève(s) sélectionné(s)`,
      });
    } else {
      setPreview({
        url: `/api/bulletins/render?${params.toString()}`,
        label: `bulletin de toute la classe (${classStudents.length} page(s))`,
      });
    }
  };

  const printPreview = () => {
    iframeRef.current?.contentWindow?.print();
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div>
        <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <FileText size={18} className="text-emerald-700" />
          Bulletin officiel — {BULLETIN_PERIODS.semestre1.documentLabel.replace('Bulletin du ', '')}
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          Consultation en <span className="font-semibold">lecture seule</span> : les notes sont
          saisies par l’administration. Vous pouvez afficher et imprimer les bulletins de vos élèves.
        </p>
      </div>

      {classes.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
          Aucune classe ne vous est affectée pour le moment.
        </p>
      ) : (
        <>
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
            <div>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Classe
                </span>
                <select
                  value={effectiveClassId}
                  onChange={(event) => {
                    setClassId(event.target.value);
                    setSelectedIds([]);
                    setPreview(null);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="mt-3 rounded-xl border border-slate-200">
                <div className="border-b border-slate-100 bg-slate-50 px-3 py-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={classStudents.length > 0 && selectedIds.length === classStudents.length}
                      onChange={toggleAll}
                      className="h-4 w-4 cursor-pointer accent-emerald-700"
                    />
                    Tous les élèves ({classStudents.length})
                  </label>
                </div>
                <div className="max-h-60 space-y-1 overflow-y-auto p-2">
                  {classStudents.map((student) => (
                    <label
                      key={student.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-800 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(student.id)}
                        onChange={() => toggleStudent(student.id)}
                        className="h-4 w-4 cursor-pointer accent-emerald-700"
                      />
                      <span className="truncate">{studentDisplayName(student)}</span>
                    </label>
                  ))}
                  {classStudents.length === 0 && (
                    <p className="px-2 py-3 text-xs text-slate-400">Aucun élève dans cette classe.</p>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => openPreview('selection')}
                  disabled={selectedIds.length === 0}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Eye size={16} />
                  Afficher la sélection ({selectedIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => openPreview('class')}
                  disabled={classStudents.length === 0}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Printer size={16} />
                  Toute la classe ({classStudents.length})
                </button>
              </div>
            </div>

            <div>
              {error && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {error}
                </p>
              )}

              {!preview && !error && (
                <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
                  Cochez un ou plusieurs élèves puis « Afficher la sélection », ou affichez/imprimez
                  les bulletins de toute la classe.
                </p>
              )}

              {preview && (
                <div className="overflow-hidden rounded-2xl border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                    <span className="text-xs text-slate-600">Aperçu A4 — {preview.label}</span>
                    <button
                      type="button"
                      onClick={printPreview}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                    >
                      <Printer size={14} />
                      Imprimer / PDF
                    </button>
                  </div>
                  <iframe
                    ref={iframeRef}
                    src={preview.url}
                    title="Bulletin officiel"
                    className="h-[60vh] w-full border-0 bg-slate-200"
                  />
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

