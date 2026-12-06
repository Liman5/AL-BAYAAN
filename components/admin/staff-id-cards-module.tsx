'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CreditCard,
  Loader2,
  Pencil,
  Printer,
  Save,
  Search,
  Settings2,
  Users,
  X,
} from 'lucide-react';
import { IdCardBack, IdCardFront } from '@/components/staff-cards/id-card';
import { useIdCardPrint } from '@/components/staff-cards/id-card-print';
import StaffCardEditor from '@/components/staff-cards/staff-card-editor';
import { matchesStaffCardSearch, type StaffCardPerson } from '@/lib/staffCards';
import {
  EMPTY_STAFF_CARD_SETTINGS,
  formatAcademicYearLabel,
  type StaffCardSettings,
} from '@/lib/staffCardSettings';

// ============================================================
// AL-BAYAAN — Module « Cartes d'identité »
//
// L'administration voit TOUTES les cartes. Chaque carte est générée
// à la volée : fond (public/staff-cards/templates) + données lues
// en base. Toute modification (formulaire, photo) met la carte à jour.
//
// À l'ouverture, les profils sans numéro d'ID reçoivent le prochain
// numéro libre (ALBYN/TCHR/25/13, …) : chaque nouvelle personne a sa
// carte sans manipulation. Le numéro reste modifiable à la main.
//
// Impression : 4 personnes par page A4, recto + verso par ligne.
//   * « Imprimer cette carte »  → la personne sélectionnée
//   * « Imprimer tout le personnel » → toutes les cartes affichées
// ============================================================

interface StaffCardsResponse {
  people: StaffCardPerson[];
  schoolName: string;
  settings: StaffCardSettings;
  stats: { total: number; withCard: number; withoutId?: number; headmasters: number };
}

interface SettingsDraft {
  academicYearLabel: string;
  expiresOn: string;
  idYearSuffix: string;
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
  const [settings, setSettings] = useState<StaffCardSettings>(EMPTY_STAFF_CARD_SETTINGS);
  const [draft, setDraft] = useState<SettingsDraft>({
    academicYearLabel: '',
    expiresOn: '',
    idYearSuffix: '',
  });
  const [showSettings, setShowSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'teacher' | 'headmaster'>('all');
  const [selectedId, setSelectedId] = useState('');
  const [editing, setEditing] = useState<StaffCardPerson | null>(null);

  const { printCards, printPortal } = useIdCardPrint(settings);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // 1. Attribution automatique des numéros d'ID manquants (idempotent).
      await fetch('/api/admin/staff-cards/assign-ids', { method: 'POST' }).catch(() => null);

      // 2. Liste des cartes + réglages du verso.
      const response = await fetch('/api/admin/staff-cards', { cache: 'no-store' });
      const payload = await response.json();

      if (!response.ok || !payload?.success) {
        setNotice({ type: 'error', text: payload?.message || 'Chargement impossible.' });
        setPeople([]);
        return;
      }

      const data = payload.data as StaffCardsResponse;
      setPeople(data.people || []);
      setStats(data.stats || { total: 0, withCard: 0, withoutId: 0, headmasters: 0 });
      setSelectedId((current) => current || data.people?.[0]?.profileId || '');

      const nextSettings = data.settings || EMPTY_STAFF_CARD_SETTINGS;
      setSettings(nextSettings);
      setDraft({
        academicYearLabel: nextSettings.academicYearLabel,
        expiresOn: nextSettings.expiresOn,
        idYearSuffix: nextSettings.idYearSuffix,
      });
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erreur réseau.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async () => {
    setSavingSettings(true);
    setNotice(null);
    try {
      const response = await fetch('/api/admin/staff-cards/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          academicYearLabel: formatAcademicYearLabel(draft.academicYearLabel),
          expiresOn: draft.expiresOn,
          idYearSuffix: draft.idYearSuffix,
        }),
      });
      const payload = await response.json();

      if (!response.ok || !payload?.success) {
        setNotice({ type: 'error', text: payload?.message || 'Enregistrement impossible.' });
        return;
      }

      const nextSettings = payload.data.settings as StaffCardSettings;
      setSettings(nextSettings);
      setDraft({
        academicYearLabel: nextSettings.academicYearLabel,
        expiresOn: nextSettings.expiresOn,
        idYearSuffix: nextSettings.idYearSuffix,
      });
      setNotice({ type: 'success', text: payload.message || 'Réglages enregistrés.' });
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erreur réseau.',
      });
    } finally {
      setSavingSettings(false);
    }
  };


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
    setEditing(person);
    setNotice({ type: 'success', text: 'Carte mise à jour.' });
  };

  const handlePrintOne = () => {
    if (!selectedPerson) {
      setNotice({ type: 'info', text: 'Choisissez d’abord une personne dans la liste.' });
      return;
    }
    printCards([selectedPerson]);
  };

  const handlePrintAll = () => {
    if (visiblePeople.length === 0) {
      setNotice({ type: 'info', text: 'Aucune carte à imprimer.' });
      return;
    }
    printCards(visiblePeople);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Personnes" value={stats.total} icon={<Users size={18} />} />
        <StatTile label="Cartes numérotées" value={stats.withCard} icon={<CreditCard size={18} />} />
        <StatTile label="Direction" value={stats.headmasters} icon={<CreditCard size={18} />} />
      </div>

      {/* Réglages du verso : années scolaires et expiration, sans refaire l'image. */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <button
          type="button"
          onClick={() => setShowSettings((current) => !current)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Settings2 size={16} className="text-emerald-700" />
            Réglages du verso (année scolaire, expiration, série d’ID)
          </span>
          <span className="truncate text-xs text-slate-500">
            {settings.academicYearLabel || '—'} · expire le {settings.expiresOn || '—'} · série{' '}
            {settings.idYearSuffix || '—'}
          </span>
        </button>

        {showSettings && (
          <div className="grid gap-3 border-t border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Année scolaire (verso)
              <input
                value={draft.academicYearLabel}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, academicYearLabel: event.target.value }))
                }
                placeholder="2026–2027"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </label>

            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Expire le (verso)
              <input
                type="date"
                value={draft.expiresOn}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, expiresOn: event.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </label>

            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Série des numéros d’ID
              <input
                value={draft.idYearSuffix}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, idYearSuffix: event.target.value }))
                }
                placeholder="25"
                maxLength={4}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </label>

            <div className="flex items-end">
              <button
                type="button"
                onClick={saveSettings}
                disabled={savingSettings}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {savingSettings ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Save size={16} />
                )}
                Enregistrer
              </button>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500 sm:col-span-2 lg:col-span-4">
              Ces deux mentions ne sont plus dans l’image du verso : elles sont imprimées à partir
              de ces réglages. « Série des numéros d’ID » = les deux chiffres utilisés dans
              ALBYN/TCHR/<strong>{draft.idYearSuffix || '25'}</strong>/NN (prochain numéro
              disponible).
            </p>
          </div>
        )}
      </div>

      {stats.withoutId ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {stats.withoutId} profil(s) sans numéro d’ID : l’attribution automatique n’a pas pu se
          faire (vérifiez que la migration 32 est appliquée).
        </div>
      ) : null}

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher (nom, numéro d’ID, profession...)"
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
            <option value="">— Choisir une personne —</option>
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
          <p className="text-sm font-semibold text-slate-700">Aucune carte à afficher</p>
          <p className="mt-1 text-xs text-slate-500">
            Importez le personnel avec « npm run db:import-staff-cards » ou ajustez la recherche.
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
                    {person.idNumber || 'Numéro d’ID non renseigné'} ·{' '}
                    {person.profession || 'Profession non renseignée'}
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
                  <IdCardBack person={person} settings={settings} />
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
