'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, FileDown, Loader2, Pencil, Printer, Search, Users, X } from 'lucide-react';
import { IdCardBack, IdCardFront } from '@/components/staff-cards/id-card';
import { useIdCardPrint } from '@/components/staff-cards/id-card-print';
import StaffCardEditor from '@/components/staff-cards/staff-card-editor';
import { formatAcademicYearLabel, matchesStaffCardSearch, type StaffCardPerson } from '@/lib/staffCards';
import {
  buildFlatCardsPdf,
  downloadBlob,
  flatPdfFilename,
  type PdfInspection,
} from '@/lib/cardPdfExport';

// ============================================================
// AL-BAYAAN â€” Module Â« Cartes d'identitÃ© Â»
//
// L'administration voit TOUTES les cartes. Chaque carte est gÃ©nÃ©rÃ©e
// Ã  la volÃ©e : fond (public/staff-cards/templates) + donnÃ©es lues
// en base. Toute modification (formulaire, photo) met la carte Ã  jour.
//
// Ã€ l'ouverture, les profils sans numÃ©ro d'ID reÃ§oivent le prochain
// numÃ©ro libre (ALBYN-TCHR-013, â€¦) : chaque nouvelle personne a sa
// carte sans manipulation. Le numÃ©ro reste modifiable Ã  la main.
//
// Impression : 4 personnes par page A4, recto + verso par ligne.
//   * Â« Imprimer cette carte Â»  â†’ la personne sÃ©lectionnÃ©e
//   * Â« Imprimer tout le personnel Â» â†’ toutes les cartes affichÃ©es
// ============================================================

interface StaffCardsResponse {
  people: StaffCardPerson[];
  schoolName: string;
  /** Année scolaire active (« 2026-2027 ») → « Academic Year » du verso. */
  academicYearName?: string | null;
  stats: { total: number; withCard: number; withoutId?: number; headmasters: number };
}

type Notice = { type: 'success' | 'error' | 'info'; text: string } | null;

export default function StaffIdCardsModule() {
  const [people, setPeople] = useState<StaffCardPerson[]>([]);
  const [stats, setStats] = useState<StaffCardsResponse['stats']>({
    total: 0,
    withCard: 0,
    withoutId: 0,
    headmasters: 0,
  });
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [academicYearName, setAcademicYearName] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'teacher' | 'headmaster'>('all');
  const [selectedId, setSelectedId] = useState('');
  const [editing, setEditing] = useState<StaffCardPerson | null>(null);

  const { printCards, printPortal } = useIdCardPrint(
    undefined,
    formatAcademicYearLabel(academicYearName),
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // 1. Attribution automatique des numÃ©ros d'ID manquants (idempotent).
      await fetch('/api/admin/staff-cards/assign-ids', { method: 'POST' }).catch(() => null);

      // 2. Liste des cartes.
      const response = await fetch('/api/admin/staff-cards', { cache: 'no-store' });
      const payload = await response.json();

      if (!response.ok || !payload?.success) {
        setNotice({ type: 'error', text: payload?.message || 'Chargement impossible.' });
        setPeople([]);
        return;
      }

      const data = payload.data as StaffCardsResponse;
      setPeople(data.people || []);
      setAcademicYearName(data.academicYearName || null);
      setStats(data.stats || { total: 0, withCard: 0, withoutId: 0, headmasters: 0 });
      setSelectedId((current) => current || data.people?.[0]?.profileId || '');
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erreur rÃ©seau.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);


  const visiblePeople = useMemo(
    () =>
      people.filter((person) => {
        if (roleFilter !== 'all' && person.role !== roleFilter) return false;
        return matchesStaffCardSearch(person, search);
      }),
    [people, roleFilter, search],
  );

  const selectedPerson = useMemo(
    () => people.find((person) => person.profileId === selectedId) || null,
    [people, selectedId],
  );

  const handleSaved = (person: StaffCardPerson) => {
    setPeople((current) =>
      current.map((item) => (item.profileId === person.profileId ? person : item)),
    );
    // La pop-up d'édition se ferme après l'enregistrement.
    setEditing(null);
    setNotice({ type: 'success', text: 'Carte mise Ã  jour.' });
  };

  const handlePrintOne = () => {
    if (!selectedPerson) {
      setNotice({ type: 'info', text: 'Choisissez dâ€™abord une personne dans la liste.' });
      return;
    }
    printCards([selectedPerson]);
  };

  const handlePrintAll = () => {
    if (visiblePeople.length === 0) {
      setNotice({ type: 'info', text: 'Aucune carte Ã  imprimer.' });
      return;
    }
    printCards(visiblePeople);
  };
  /**
   * Export PDF APLATI : une image 600 dpi par face (recto/verso), sans
   * texte ni calque. Les données sont TOUJOURS rechargées depuis la base
   * juste avant le rendu, pour que la moindre modification apparaisse.
   */
  const handleExportPdf = async (scope: 'one' | 'all') => {
    const targets = scope === 'one' ? (selectedPerson ? [selectedPerson] : []) : visiblePeople;
    if (targets.length === 0) {
      setNotice({
        type: 'info',
        text: scope === 'one' ? 'Choisissez d’abord une personne.' : 'Aucune carte à exporter.',
      });
      return;
    }

    setExporting(true);
    setExportProgress(null);
    setNotice(null);

    try {
      // 1. Données actuelles (aucun cache).
      const response = await fetch('/api/admin/staff-cards', { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || 'Rechargement des données impossible.');
      }

      const fresh = (payload.data.people || []) as StaffCardPerson[];
      const byId = new Map(fresh.map((person) => [person.profileId, person]));
      const entries = targets
        .map((person) => byId.get(person.profileId))
        .filter(Boolean)
        .map((person) => ({ person: person as StaffCardPerson }));

      if (entries.length === 0) throw new Error('Aucune carte correspondante en base.');

      // 2. Rendu aplati + contrôle automatique du PDF.
      const result = await buildFlatCardsPdf(entries, {
        dpi: 600,
        withBacks: true,
        format: 'jpeg',
        quality: 0.95,
        academicYearLabel: formatAcademicYearLabel(
          (payload.data as StaffCardsResponse).academicYearName ?? academicYearName,
        ),
        onProgress: (done, total) => setExportProgress({ done, total }),
      });

      if (!result.inspection.ok) {
        throw new Error(
          `Le PDF n’a pas pu être aplati (${result.inspection.details}). ` +
            'Aucun fichier n’a été enregistré.',
        );
      }

      downloadBlob(result.blob, flatPdfFilename(scope === 'one' ? 'carte' : 'cartes-personnel'));
      setNotice({
        type: 'success',
        text:
          `PDF aplati généré : ${result.faces} image(s) sur ${result.inspection.pages} page(s) — ` +
          `${result.inspection.details}${result.regenerated ? ' (régénéré en PNG)' : ''}.`,
      });
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Export PDF impossible.',
      });
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  };



  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Personnes" value={stats.total} icon={<Users size={18} />} />
        <StatTile label="Cartes numÃ©rotÃ©es" value={stats.withCard} icon={<CreditCard size={18} />} />
        <StatTile label="Direction" value={stats.headmasters} icon={<CreditCard size={18} />} />
      </div>


      {stats.withoutId ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {stats.withoutId} profil(s) sans numÃ©ro dâ€™ID : lâ€™attribution automatique nâ€™a pas pu se
          faire (vÃ©rifiez que la migration 32 est appliquÃ©e).
        </div>
      ) : null}

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher (nom, numÃ©ro dâ€™ID, profession...)"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as typeof roleFilter)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">Tout le personnel</option>
            <option value="teacher">Enseignants</option>
            <option value="headmaster">Direction</option>
          </select>
          <select
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
            className="max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">â€” Choisir une personne â€”</option>
            {people.map((person) => (
              <option key={person.profileId} value={person.profileId}>
                {person.firstName} {person.lastName}
                {person.idNumber ? ` (${person.idNumber})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintOne}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
          >
            <Printer size={16} />
            Imprimer cette carte
          </button>
          <button
            type="button"
            onClick={handlePrintAll}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 px-4 py-2 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-50"
          >
            <Printer size={16} />
            Imprimer tout le personnel
          </button>
          <button
            type="button"
            onClick={() => void handleExportPdf('one')}
            disabled={exporting}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
            title="PDF aplati 600 dpi : une image par face, sans texte éditable"
          >
            {exporting ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
            PDF aplati (cette carte)
          </button>
          <button
            type="button"
            onClick={() => void handleExportPdf('all')}
            disabled={exporting}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-900 px-4 py-2 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 disabled:opacity-60"
            title="PDF aplati 600 dpi de tout le personnel affiché"
          >
            {exporting ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
            PDF aplati (tout le personnel)
          </button>
          {exportProgress && (
            <span className="text-xs font-medium text-slate-500">
              {exportProgress.done}/{exportProgress.total} faces…
            </span>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            notice.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-sky-200 bg-sky-50 text-sky-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 size={18} className="animate-spin" />
          Chargement des cartes...
        </div>
      ) : visiblePeople.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center">
          <p className="text-sm font-semibold text-slate-700">Aucune carte Ã  afficher</p>
          <p className="mt-1 text-xs text-slate-500">
            Importez le personnel avec Â« npm run db:import-staff-cards Â» ou ajustez la recherche.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePeople.map((person) => (
            <div
              key={person.profileId}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {person.firstName} {person.lastName}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {person.idNumber || 'NumÃ©ro dâ€™ID non renseignÃ©'} Â·{' '}
                    {person.profession || 'Profession non renseignÃ©e'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => printCards([person])}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <Printer size={14} />
                    Imprimer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(person.profileId);
                      setEditing(person);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <Pencil size={14} />
                    Modifier
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto pb-1">
                <div className="id-sheet-row">
                  <IdCardFront person={person} />
                  <IdCardBack person={person} academicYearLabel={formatAcademicYearLabel(academicYearName)} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <StaffCardEditor
          person={editing}
          mode="admin"
          onCancel={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}

      {printPortal}
    </div>
  );
}

function StatTile({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
        {icon}
      </span>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="text-lg font-bold text-slate-900">{value}</p>
      </div>
    </div>
  );
}
