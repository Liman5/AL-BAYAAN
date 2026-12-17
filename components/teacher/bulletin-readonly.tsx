'use client';

import { useMemo, useRef, useState } from 'react';
import { Eye, FileText, Printer } from 'lucide-react';
import { BULLETIN_PERIODS } from '@/lib/bulletins';

// ============================================================
// AL-BAYAAN — Bulletin officiel en LECTURE SEULE (enseignant)
//
// L'enseignant peut consulter — sans rien saisir — le bulletin
// officiel du 1er semestre des élèves de SES classes :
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
  const [studentId, setStudentId] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const effectiveClassId = classId || firstClassId;

  const classStudents = useMemo(
    () => students.filter((student) => !effectiveClassId || student.classId === effectiveClassId),
    [students, effectiveClassId],
  );

  const openPreview = (targetStudentId?: string) => {
    setError(null);
    if (!effectiveClassId) {
      setError('Aucune classe ne vous est affectée pour le moment.');
      return;
    }
    const params = new URLSearchParams({ classId: effectiveClassId, period: 'semestre1' });
    if (targetStudentId) params.set('studentId', targetStudentId);
    setPreviewUrl(`/api/bulletins/render?${params.toString()}`);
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
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Classe
              </span>
              <select
                value={effectiveClassId}
                onChange={(event) => {
                  setClassId(event.target.value);
                  setStudentId('');
                  setPreviewUrl('');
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

            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Élève
              </span>
              <select
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              >
                <option value="">Toute la classe ({classStudents.length} élèves)</option>
                {classStudents.map((student) => (
                  <option key={student.id} value={student.id}>
                    {studentDisplayName(student)}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => openPreview(studentId || undefined)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
              >
                <Eye size={16} />
                Afficher le bulletin
              </button>
            </div>
          </div>

          {error && (
            <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          )}

          {previewUrl && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                <span className="text-xs text-slate-600">
                  Aperçu A4 —{' '}
                  {studentId
                    ? 'bulletin individuel'
                    : `bulletin de la classe (${classStudents.length} page(s))`}
                </span>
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
                src={previewUrl}
                title="Bulletin officiel"
                className="h-[70vh] w-full border-0 bg-slate-200"
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}

