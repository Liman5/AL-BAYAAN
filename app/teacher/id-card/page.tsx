'use client';
import { getSessionHeaders } from '@/services/auth.service';

import { useEffect, useState } from 'react';
import {
  BarChart3,
  Calendar,
  FileText,
  Home,
  IdCard,
  Loader2,
  Pencil,
  Printer,
  Users,
} from 'lucide-react';
import AppShell from '@/components/ui/app-shell';
import { IdCardBack, IdCardFront } from '@/components/staff-cards/id-card';
import { useIdCardPrint } from '@/components/staff-cards/id-card-print';
import StaffCardEditor from '@/components/staff-cards/staff-card-editor';
import { getAuthUserIdFromCookie } from '@/lib/authClient';
import { formatAcademicYearLabel, type StaffCardPerson } from '@/lib/staffCards';

// ============================================================
// AL-BAYAAN — « Ma carte d'identité » (espace enseignant)
//
// L'enseignant ne voit que SA carte (identité déduite du cookie
// `userId`, vérifiée en base). Il peut corriger ses informations
// et sa photo ; le numéro d'ID et le rôle restent gérés par
// l'administration.
// ============================================================

const navItems = [
  { label: 'Accueil', href: '/teacher/dashboard', icon: <Home size={20} /> },
  { label: 'Élèves', href: '/teacher/students', icon: <Users size={20} /> },
  { label: 'Exercices', href: '/teacher/exercises', icon: <FileText size={20} /> },
  { label: 'Notes', href: '/teacher/grades', icon: <BarChart3 size={20} /> },
  { label: 'Plan', href: '/teacher/planning', icon: <Calendar size={20} /> },
  { label: 'Ma carte', href: '/teacher/id-card', icon: <IdCard size={20} /> },
];

export default function TeacherIdCardPage() {
  const [person, setPerson] = useState<StaffCardPerson | null>(null);
  const [academicYearName, setAcademicYearName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const { printCards, printPortal } = useIdCardPrint(
    undefined,
    formatAcademicYearLabel(academicYearName),
  );

  useEffect(() => {
    async function load() {
      const userId = getAuthUserIdFromCookie();
      if (!userId) {
        setError('Session introuvable. Reconnectez-vous pour voir votre carte.');
        setLoading(false);
        return;
      }

      try {
        const response = await fetch('/api/teacher/id-card', { cache: 'no-store', headers: await getSessionHeaders() });
        const payload = await response.json();
        if (!response.ok || !payload?.success) {
          setError(payload?.message || 'Carte indisponible.');
          return;
        }
        setPerson(payload.data.person as StaffCardPerson);
        setAcademicYearName(payload.data.academicYearName ?? null);
      } catch (err: any) {
        setError(err?.message || 'Carte indisponible.');
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, []);

  const fullName = person ? `${person.firstName} ${person.lastName}`.trim() : 'Mon profil';

  return (
    <AppShell
      navItems={navItems}
      title="Espace Enseignant"
      subtitle="AL-BAYAAN"
      userName={fullName || 'Enseignant'}
      userRole="Enseignant"
      notifications={[]}
      headerTitle="Ma carte d’identité"
      variant="topbar"
    >
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">Ma carte d’identité</h2>
          <p className="mt-1 text-sm text-slate-600">
            Les informations affichées proviennent de votre profil. Vous pouvez les corriger :
            la carte se met à jour immédiatement.
          </p>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
            <Loader2 size={18} className="animate-spin" />
            Chargement de votre carte...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800">
            {error}
          </div>
        ) : person ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => printCards([person])}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
              >
                <Printer size={16} />
                Imprimer cette carte
              </button>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Pencil size={16} />
                Modifier mes informations
              </button>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="id-sheet-row">
                <IdCardFront person={person} />
                <IdCardBack person={person} academicYearLabel={formatAcademicYearLabel(academicYearName)} />
              </div>
            </div>

            {editing && (
              <StaffCardEditor
                person={person}
                mode="teacher"
                onCancel={() => setEditing(false)}
                onSaved={(updated) => {
                  setPerson(updated);
                  setEditing(false);
                }}
              />
            )}
          </div>
        ) : null}

        {printPortal}
      </div>
    </AppShell>
  );
}
