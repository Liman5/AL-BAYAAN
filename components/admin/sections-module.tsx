'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BookOpen,
  Check,
  GraduationCap,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  SECTION_COLOR_OPTIONS,
  SECTION_ICONS,
  memberInitials,
  sectionPalette,
  type SectionMember,
  type SectionsPayload,
  type SectionSummary,
} from '@/lib/sections';

// ============================================================
// AL-BAYAAN — Module « Sections » (administration)
//
// L'école est scindée en sections (anglais, arabe, français, coran).
//   * chaque section affiche son nombre d'élèves, de classes et
//     d'enseignants ;
//   * un élève peut suivre plusieurs sections (arabe + français…) ;
//   * une classe peut appartenir à plusieurs sections (fusion) ;
//   * un enseignant peut être rattaché à plusieurs sections et voit
//     alors tous les élèves de ces sections.
//
// L'affectation est immédiate (aucun enregistrement global) : chaque
// ajout/retrait appelle /api/admin/sections/assign.
// ============================================================

type MemberKind = 'student' | 'class' | 'teacher';

interface KindConfig {
  label: string;
  plural: string;
  icon: ReactNode;
  empty: string;
}

const KIND_CONFIG: Record<MemberKind, KindConfig> = {
  student: {
    label: 'Élève',
    plural: 'Élèves',
    icon: <Users size={16} />,
    empty: 'Aucun élève rattaché à cette section.',
  },
  class: {
    label: 'Classe',
    plural: 'Classes',
    icon: <BookOpen size={16} />,
    empty: 'Aucune classe rattachée à cette section.',
  },
  teacher: {
    label: 'Enseignant',
    plural: 'Enseignants',
    icon: <GraduationCap size={16} />,
    empty: 'Aucun enseignant rattaché à cette section.',
  },
};

interface FormState {
  id?: string;
  name: string;
  code: string;
  description: string;
  color: string;
}

const EMPTY_FORM: FormState = {
  name: '',
  code: '',
  description: '',
  color: 'emerald',
};

export default function SectionsModule() {
  const [payload, setPayload] = useState<SectionsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [activeKind, setActiveKind] = useState<MemberKind>('student');
  const [memberSearch, setMemberSearch] = useState('');
  const [pendingMemberId, setPendingMemberId] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [form, setForm] = useState<FormState | null>(null);
  const [formSaving, setFormSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/sections', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setError(result.message || 'Chargement des sections impossible.');
        return;
      }
      setPayload(result.data as SectionsPayload);
    } catch (err: any) {
      setError(err?.message || 'Erreur réseau.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sections = payload?.sections ?? [];
  const selectedSection = useMemo(
    () => sections.find((section) => section.id === selectedSectionId) || null,
    [sections, selectedSectionId],
  );

  const membersByKind = useMemo<Record<MemberKind, SectionMember[]>>(
    () => ({
      student: payload?.students ?? [],
      class: payload?.classes ?? [],
      teacher: payload?.teachers ?? [],
    }),
    [payload],
  );

  const unassigned = useMemo(() => {
    const count = (kind: MemberKind) =>
      membersByKind[kind].filter((member) => member.sectionIds.length === 0).length;
    return {
      students: count('student'),
      classes: count('class'),
      teachers: count('teacher'),
    };
  }, [membersByKind]);

  const assign = async (kind: MemberKind, memberId: string, sectionIds: string[]) => {
    setBusyKey(`${kind}:${memberId}`);
    setNotice(null);
    try {
      const response = await fetch('/api/admin/sections/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, id: memberId, sectionIds }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setNotice({ type: 'error', text: result.message || 'Affectation impossible.' });
        return false;
      }
      await load();
      return true;
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Erreur réseau.' });
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  const toggleMembership = async (kind: MemberKind, member: SectionMember) => {
    if (!selectedSection) return;
    const has = member.sectionIds.includes(selectedSection.id);
    const next = has
      ? member.sectionIds.filter((id) => id !== selectedSection.id)
      : [...member.sectionIds, selectedSection.id];

    const ok = await assign(kind, member.id, next);
    if (ok) {
      setNotice({
        type: 'success',
        text: has
          ? `${member.name} retiré(e) de ${selectedSection.name}.`
          : `${member.name} ajouté(e) à ${selectedSection.name}.`,
      });
    }
  };

  const addMemberById = async (kind: MemberKind) => {
    if (!selectedSection || !pendingMemberId) return;
    const member = membersByKind[kind].find((item) => item.id === pendingMemberId);
    if (!member) return;
    const ok = await assign(kind, member.id, [...member.sectionIds, selectedSection.id]);
    if (ok) {
      setPendingMemberId('');
      setNotice({
        type: 'success',
        text: `${member.name} ajouté(e) à ${selectedSection.name}.`,
      });
    }
  };

  const submitForm = async () => {
    if (!form) return;
    const name = form.name.trim();
    if (!name) {
      setNotice({ type: 'error', text: 'Le nom de la section est requis.' });
      return;
    }

    setFormSaving(true);
    setNotice(null);
    try {
      const isEdit = Boolean(form.id);
      const response = await fetch('/api/admin/sections', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: form.id,
          name,
          code: form.code.trim() || undefined,
          description: form.description.trim(),
          color: form.color,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setNotice({ type: 'error', text: result.message || 'Enregistrement impossible.' });
        return;
      }
      setForm(null);
      await load();
      setNotice({
        type: 'success',
        text: isEdit ? 'Section mise à jour.' : `Section « ${name} » créée.`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Erreur réseau.' });
    } finally {
      setFormSaving(false);
    }
  };

  const removeSection = async (section: SectionSummary) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Supprimer la section « ${section.name} » ?`)
    ) {
      return;
    }

    setBusyKey(`section:${section.id}`);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/sections?id=${encodeURIComponent(section.id)}`, {
        method: 'DELETE',
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setNotice({ type: 'error', text: result.message || 'Suppression impossible.' });
        return;
      }
      setSelectedSectionId(null);
      await load();
      setNotice({ type: 'success', text: 'Section supprimée.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Erreur réseau.' });
    } finally {
      setBusyKey(null);
    }
  };

  // Membres de la section affichée + candidats à l'ajout.
  const currentMembers = useMemo(() => {
    if (!selectedSection) return [] as SectionMember[];
    const term = memberSearch.trim().toLowerCase();
    return membersByKind[activeKind]
      .filter((member) => member.sectionIds.includes(selectedSection.id))
      .filter((member) =>
        term
          ? `${member.name} ${member.matricule} ${member.subtitle}`
              .toLowerCase()
              .includes(term)
          : true,
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [activeKind, memberSearch, membersByKind, selectedSection]);

  const availableMembers = useMemo(() => {
    if (!selectedSection) return [] as SectionMember[];
    return membersByKind[activeKind]
      .filter((member) => !member.sectionIds.includes(selectedSection.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [activeKind, membersByKind, selectedSection]);

  const migrationRequired = payload?.migrationRequired === true;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* En-tête */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <Layers size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Sections de l’établissement</h2>
            <p className="text-sm text-slate-500">
              Anglais, arabe, français et coran — effectifs, classes et enseignants.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-600 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            Rafraîchir
          </button>
          <button
            type="button"
            onClick={() => setForm({ ...EMPTY_FORM })}
            disabled={migrationRequired}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
          >
            <Plus size={16} />
            Nouvelle section
          </button>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {notice && (
        <div
          className={`flex items-start justify-between gap-3 rounded-2xl px-4 py-3 text-sm ${
            notice.type === 'success'
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>
      )}

      {migrationRequired && (
        <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900">
          <p className="font-semibold">Migration SQL requise (une seule fois)</p>
          <p>
            Exécutez{' '}
            <code className="rounded bg-white/70 px-1.5 py-0.5">prisma/sql/36-sections.sql</code>{' '}
            dans Supabase → SQL Editor, puis cliquez sur « Rafraîchir ». Les quatre sections
            (anglais, arabe, français, coran) seront créées automatiquement.
          </p>
        </div>
      )}

      {/* Synthèse globale */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Élèves', value: payload?.students.length ?? 0, icon: <Users size={18} /> },
          { label: 'Classes', value: payload?.classes.length ?? 0, icon: <BookOpen size={18} /> },
          {
            label: 'Enseignants',
            value: payload?.teachers.length ?? 0,
            icon: <GraduationCap size={18} />,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              {item.icon}
            </span>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {item.label}
              </p>
              <p className="text-xl font-bold text-slate-900">{item.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Cartes des sections */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sections.map((section) => {
          const palette = sectionPalette(section.color);
          const active = section.id === selectedSectionId;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => {
                setSelectedSectionId(active ? null : section.id);
                setMemberSearch('');
                setPendingMemberId('');
              }}
              className={`group relative overflow-hidden rounded-3xl border bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg ${
                active ? 'border-emerald-400 ring-2 ring-emerald-200' : 'border-slate-200'
              }`}
            >
              <div className={`absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r ${palette.card}`} />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-base font-bold text-slate-900">
                    <span className="mr-1.5">{SECTION_ICONS[section.code] || '📚'}</span>
                    {section.name}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                    {section.description || `Code : ${section.code}`}
                  </p>
                </div>
                {!section.isActive && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                    Inactive
                  </span>
                )}
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[
                  { label: 'Élèves', value: section.counts.students },
                  { label: 'Classes', value: section.counts.classes },
                  { label: 'Profs', value: section.counts.teachers },
                ].map((cell) => (
                  <div key={cell.label} className="rounded-xl bg-slate-50 px-2 py-2">
                    <p className="text-lg font-bold text-slate-900">{cell.value}</p>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                      {cell.label}
                    </p>
                  </div>
                ))}
              </div>

              <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                {active ? 'Fermer le détail' : 'Voir et affecter'}
                <span aria-hidden="true">→</span>
              </p>
            </button>
          );
        })}

        {/* Personnes / classes sans section */}
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-5">
          <p className="text-base font-bold text-slate-900">Sans section</p>
          <p className="mt-0.5 text-xs text-slate-500">
            À rattacher à une section (ou à laisser pour une classe commune).
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              { label: 'Élèves', value: unassigned.students },
              { label: 'Classes', value: unassigned.classes },
              { label: 'Profs', value: unassigned.teachers },
            ].map((cell) => (
              <div key={cell.label} className="rounded-xl bg-slate-50 px-2 py-2">
                <p className="text-lg font-bold text-slate-900">{cell.value}</p>
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  {cell.label}
                </p>
              </div>
            ))}
          </div>
        </div>

        {!loading && sections.length === 0 && !migrationRequired && (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center text-sm text-slate-500">
            Aucune section. Créez-en une avec « Nouvelle section ».
          </div>
        )}
      </div>

      {selectedSection && (
        <div className="rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                <span className="mr-1.5">{SECTION_ICONS[selectedSection.code] || '📚'}</span>
                {selectedSection.name}
              </h3>
              <p className="text-xs text-slate-500">
                {selectedSection.counts.students} élève(s) · {selectedSection.counts.classes}{' '}
                classe(s) · {selectedSection.counts.teachers} enseignant(s)
                {payload?.academicYear ? ` · ${payload.academicYear.name}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setForm({
                    id: selectedSection.id,
                    name: selectedSection.name,
                    code: selectedSection.code,
                    description: selectedSection.description || '',
                    color: selectedSection.color,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <Pencil size={14} />
                Renommer
              </button>
              <button
                type="button"
                onClick={() => removeSection(selectedSection)}
                disabled={busyKey === `section:${selectedSection.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
              >
                <Trash2 size={14} />
                Supprimer
              </button>
              <button
                type="button"
                onClick={() => setSelectedSectionId(null)}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200"
              >
                <X size={14} />
                Fermer
              </button>
            </div>
          </div>

          {/* Onglets */}
          <div className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3 py-2">
            {(['student', 'class', 'teacher'] as MemberKind[]).map((kind) => {
              const config = KIND_CONFIG[kind];
              const count = membersByKind[kind].filter((member) =>
                member.sectionIds.includes(selectedSection.id),
              ).length;
              const active = kind === activeKind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setActiveKind(kind);
                    setPendingMemberId('');
                    setMemberSearch('');
                  }}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {config.icon}
                  {config.plural}
                  <span
                    className={`rounded-full px-1.5 text-[11px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Barre d'ajout + recherche */}
          <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={16}
              />
              <input
                type="text"
                value={memberSearch}
                onChange={(event) => setMemberSearch(event.target.value)}
                placeholder={`Rechercher un ${KIND_CONFIG[activeKind].label.toLowerCase()}…`}
                className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={pendingMemberId}
                onChange={(event) => setPendingMemberId(event.target.value)}
                disabled={availableMembers.length === 0}
                className="max-w-[260px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-emerald-400 disabled:opacity-60"
              >
                <option value="">
                  {availableMembers.length === 0
                    ? `Aucun ${KIND_CONFIG[activeKind].label.toLowerCase()} disponible`
                    : `Choisir un ${KIND_CONFIG[activeKind].label.toLowerCase()}…`}
                </option>
                {availableMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                    {member.matricule ? ` — ${member.matricule}` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => addMemberById(activeKind)}
                disabled={!pendingMemberId || busyKey !== null}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Plus size={16} />
                Ajouter
              </button>
            </div>
          </div>
          {/* Liste des membres */}
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {currentMembers.map((member) => {
              const others = member.sectionIds
                .filter((id) => id !== selectedSection.id)
                .map((id) => sections.find((section) => section.id === id))
                .filter(Boolean) as SectionSummary[];
              const busy = busyKey === `${activeKind}:${member.id}`;

              return (
                <div
                  key={member.id}
                  className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-[11px] font-bold text-white">
                      {memberInitials(member.name)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {member.name}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {[member.subtitle, member.matricule].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {others.length > 0 && (
                      <div className="hidden flex-wrap items-center gap-1 lg:flex">
                        {others.map((other) => {
                          const palette = sectionPalette(other.color);
                          return (
                            <span
                              key={other.id}
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${palette.badge}`}
                            >
                              {other.name}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleMembership(activeKind, member)}
                    disabled={busy}
                    className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60 sm:self-auto"
                  >
                    <X size={14} />
                    {busy ? 'Retrait…' : 'Retirer'}
                  </button>
                </div>
              );
            })}

            {currentMembers.length === 0 && (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                {memberSearch
                  ? 'Aucun résultat pour cette recherche.'
                  : KIND_CONFIG[activeKind].empty}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Formulaire (création / renommage) */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-bold text-slate-900">
                {form.id ? 'Modifier la section' : 'Nouvelle section'}
              </h3>
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Fermer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Nom de la section
                </span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => (current ? { ...current, name: event.target.value } : current))
                  }
                  placeholder="Section arabe"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Code
                </span>
                <input
                  type="text"
                  value={form.code}
                  onChange={(event) =>
                    setForm((current) => (current ? { ...current, code: event.target.value } : current))
                  }
                  disabled={Boolean(form.id)}
                  placeholder="Laisser vide pour générer automatiquement"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50 disabled:text-slate-400"
                />
                <span className="mt-1 block text-[11px] text-slate-400">
                  Identifiant technique (anglais, arabe, français, coran…). Non modifiable ensuite.
                </span>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Description
                </span>
                <textarea
                  value={form.description}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, description: event.target.value } : current,
                    )
                  }
                  rows={2}
                  className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <div>
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Couleur
                </span>
                <div className="flex flex-wrap gap-2">
                  {SECTION_COLOR_OPTIONS.map((color) => {
                    const palette = sectionPalette(color);
                    const active = form.color === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() =>
                          setForm((current) => (current ? { ...current, color } : current))
                        }
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold capitalize transition-all ${
                          active
                            ? 'border-slate-900 ring-2 ring-slate-200'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span className={`h-3 w-3 rounded-full ${palette.dot}`} />
                        {color}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={submitForm}
                disabled={formSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <Check size={16} />
                {formSaving ? 'Enregistrement…' : form.id ? 'Enregistrer' : 'Créer la section'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
