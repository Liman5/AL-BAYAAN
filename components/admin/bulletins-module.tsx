'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Pencil,
  Printer,
  Save,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { fetchAdminClasses } from '@/services/db.service';
import { getSessionHeaders } from '@/services/auth.service';
import { isInstalledAndroidApp } from '@/lib/androidAppDownload';
import { ANDROID_SYSTEM_PRINT_PATH, hasNativeBulletinPrint, prepareBulletinPrint } from '@/lib/bulletinPrint';
import {
  BULLETIN_PERIODS,
  BULLETIN_SUBJECTS,
  DEFAULT_BULLETIN_PERIOD,
  isSixthGradeBulletin,
  type AppreciationChoice,
  type AppreciationMode,
  type BulletinConfig,
  type BulletinGradeValues,
  type BulletinPeriodKey,
} from '@/lib/bulletins';

// ============================================================
// AL-BAYAAN — Administration des bulletins officiels
//
// Le bulletin imprimé est le gabarit HTML officiel
// (data/bulletins/bulletin-modele.html) servi par
// /api/bulletins/render.
//
// Ici, l'administration :
//   * choisit la classe (6e) et la période (1er trimestre) ;
//   * saisit les notes brutes (Int.1, Int.2, Int.3, Dev., Compo)
//     et la vie scolaire (retards, absences, appréciations…) ;
//   * génère le bulletin d'un élève ou de toute la classe ;
//   * l'imprime / l'exporte en PDF A4 (arrière-plans activés).
// ============================================================

interface ClassOption {
  id: string;
  name: string;
  level?: string;
  academic_year_id?: string;
  academic_years?: { id: string; name: string } | { id: string; name: string }[] | null;
  student_enrollments?: Array<{ student_id?: string; academic_year_id?: string; status?: string }>;
}

interface SummaryRow {
  studentId: string;
  retards: number | null;
  absences: number | null;
  sanctions: string | null;
  observations: string | null;
  travail: string | null;
  conduite: string | null;
  assiduite: string | null;
  lieuEdition: string | null;
  dateEdition: string | null;
  distinction?: string | null;
  generalAppreciationMode?: string | null;
  generalAppreciation?: string | null;
}

interface StudentRow {
  id: string;
  matricule: string;
  firstName: string;
  lastName: string;
  gender: string;
  dateOfBirth: string;
  status: string;
  moyenne: number | null;
  rang: string;
  rankTied?: boolean;
  missingSubjects?: string[];
  provisionalAverage?: number | null;
  grades: Record<string, BulletinGradeValues>;
  summary: SummaryRow | null;
}

interface BulletinData {
  period: BulletinPeriodKey;
  periodLabel: string;
  documentLabel: string;
  academicYear: { id: string; name: string } | null;
  class: { id: string; name: string; level: string } | null;
  students: StudentRow[];
  classStats: {
    effectif: number;
    moyenneClasse: number | null;
    plusForte: number | null;
    plusFaible: number | null;
  };
  migrationRequired: boolean;
  message: string | null;
  overridesMigrationRequired?: boolean;
  overridesMessage?: string | null;
  settingsMigrationRequired?: boolean;
  settingsMessage?: string | null;
  config?: BulletinConfig;
}

interface EntryFormState {
  grades: Record<
    string,
    {
      inter1: string;
      inter2: string;
      inter3: string;
      dev: string;
      compo: string;
      appreciationMode: AppreciationChoice;
      appreciation: string;
    }
  >;
  retards: string;
  absences: string;
  sanctions: string;
  observations: string;
  travail: string;
  conduite: string;
  assiduite: string;
  lieuEdition: string;
  dateEdition: string;
  /** Distinction : 'inherit' = configuration, 'auto' = calculée, sinon imposée. */
  distinction: string;
  generalAppreciationMode: AppreciationChoice;
  generalAppreciation: string;
}

interface ConfigFormState {
  defaultAppreciationMode: AppreciationMode;
  subjectModes: Record<string, '' | AppreciationMode>;
  subjectTexts: Record<string, string>;
  defaultDistinction: string;
  generalAppreciationMode: AppreciationMode;
  generalAppreciation: string;
  lieuEdition: string;
  dateEdition: string;
}

/** Choix par élève : suit la configuration globale, ou surcharge explicite. */
const APPRECIATION_CHOICE_OPTIONS: Array<{ value: AppreciationChoice; label: string }> = [
  { value: 'inherit', label: 'Selon la configuration du bulletin' },
  { value: 'auto', label: 'Automatique (calculée)' },
  { value: 'custom', label: 'Texte personnalisé' },
  { value: 'blank', label: 'Vide (à écrire à la main)' },
];

const DISTINCTION_CHOICE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'inherit', label: 'Selon la configuration du bulletin' },
  { value: 'auto', label: 'Automatique (selon la moyenne)' },
  { value: 'none', label: 'Aucune distinction' },
  { value: 'hon', label: "Tableau d'honneur" },
  { value: 'enc', label: 'Encouragements' },
  { value: 'fel', label: 'Félicitations' },
];

/** Options de configuration globale. */
const CONFIG_APPRECIATION_OPTIONS: Array<{ value: AppreciationMode; label: string }> = [
  { value: 'auto', label: 'Remplies automatiquement par le système' },
  { value: 'blank', label: 'Laissées vides (écrites à la main)' },
];

const CONFIG_SUBJECT_MODE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Selon le réglage global' },
  { value: 'auto', label: 'Automatique (calculée)' },
  { value: 'custom', label: 'Texte personnalisé' },
  { value: 'blank', label: 'Vide (à écrire à la main)' },
];

const CONFIG_DISTINCTION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Calculée automatiquement (selon la moyenne)' },
  { value: 'none', label: 'Aucune distinction' },
  { value: 'hon', label: "Tableau d'honneur" },
  { value: 'enc', label: 'Encouragements' },
  { value: 'fel', label: 'Félicitations' },
];

const CONFIG_GENERAL_APPRECIATION_OPTIONS: Array<{ value: AppreciationMode; label: string }> = [
  { value: 'auto', label: 'Automatique (calculée)' },
  { value: 'custom', label: 'Texte identique pour tous' },
  { value: 'blank', label: 'Vide / masquée (à écrire à la main)' },
];

const SUMMARY_FIELDS: Array<{ key: keyof Omit<EntryFormState, 'grades'>; label: string; type?: string }> = [
  { key: 'retards', label: 'Retards (fois)', type: 'number' },
  { key: 'absences', label: 'Absences (h)', type: 'number' },
  { key: 'sanctions', label: 'Sanctions' },
  { key: 'observations', label: 'Observations' },
  { key: 'travail', label: 'Travail' },
  { key: 'conduite', label: 'Conduite' },
  { key: 'assiduite', label: 'Assiduité' },
  { key: 'lieuEdition', label: 'Fait à' },
  { key: 'dateEdition', label: 'Le' },
];

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200';

function numToStr(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

function formatAverage(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return value.toFixed(2).replace('.', ',');
}

function yearNameOf(cls: ClassOption): string {
  const year = Array.isArray(cls.academic_years) ? cls.academic_years[0] : cls.academic_years;
  return year?.name || '';
}

export default function BulletinsModule() {
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [period, setPeriod] = useState<BulletinPeriodKey>(DEFAULT_BULLETIN_PERIOD);

  const [data, setData] = useState<BulletinData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editing, setEditing] = useState<StudentRow | null>(null);
  const [entryForm, setEntryForm] = useState<EntryFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string; expectedCount: number } | null>(null);
  const [previewDocument, setPreviewDocument] = useState<{ request: { title: string; url: string; expectedCount: number }; blobUrl?: string; error?: string } | null>(null);
  const previewBlobUrl = previewDocument?.request === preview ? previewDocument?.blobUrl : undefined;
  const previewError = previewDocument?.request === preview ? previewDocument?.error : undefined;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [configOpen, setConfigOpen] = useState(false);
  const [configForm, setConfigForm] = useState<ConfigFormState | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const printFrame = useRef<HTMLIFrameElement>(null);
  const printSheet = useRef<HTMLElement | null>(null);
  const [printReadyUrl, setPrintReadyUrl] = useState<string>();
  const [printError, setPrintError] = useState<string>();
  const [agent, setAgent] = useState('');
  useEffect(() => setAgent(navigator.userAgent), []);
  const nativePrint = hasNativeBulletinPrint(agent);
  const inAndroidApp = isInstalledAndroidApp(agent);
  const printReady = Boolean(previewBlobUrl && printReadyUrl === previewBlobUrl);

  // --- Classes (réutilise l'API admin des classes) ---
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = ((await fetchAdminClasses()) as ClassOption[]) || [];
        if (cancelled) return;
        setClasses(list);
        // Priorité : classe de 6e de l'année la plus récente.
        const sorted = [...list].sort((a, b) => yearNameOf(b).localeCompare(yearNameOf(a)));
        const sixieme = sorted.find((cls) => /6\s*(e|ème|eme)/i.test(cls.name));
        const initial = sixieme || sorted[0];
        if (initial) setSelectedClassId(initial.id);
      } catch {
        if (!cancelled) setError('Impossible de charger les classes.');
      } finally {
        if (!cancelled) setLoadingClasses(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadData = useCallback(async () => {
    if (!selectedClassId) {
      setData(null);
      return;
    }
    setLoadingData(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/bulletins?classId=${encodeURIComponent(selectedClassId)}&period=${period}`,
        { cache: 'no-store' },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.success) {
        setData(null);
        setError(payload?.message || `Chargement impossible (HTTP ${response.status}).`);
        return;
      }
      setData(payload.data as BulletinData);
      setSelectedIds([]);
    } catch (err: any) {
      setError(err?.message || 'Chargement des bulletins impossible.');
    } finally {
      setLoadingData(false);
    }
  }, [selectedClassId, period]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // --- Fermeture des modales (Échap + défilement bloqué) ---
  useEffect(() => {
    if (!preview && !editing && !configOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (preview) setPreview(null);
      else if (configOpen && !savingConfig) {
        setConfigOpen(false);
        setConfigForm(null);
      } else if (editing && !saving) {
        setEditing(null);
        setEntryForm(null);
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [preview, editing, saving, configOpen, savingConfig]);


  useEffect(() => {
    if (!preview) return;
    const requestUrl = preview.url;
    const controller = new AbortController();
    let blobUrl: string | undefined;
    void (async () => {
      try {
        const response = await fetch(requestUrl, { headers: await getSessionHeaders(), cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.message || 'Bulletin indisponible.');
        const body = await response.blob();
        if (controller.signal.aborted) return;
        blobUrl = URL.createObjectURL(body);
        setPreviewDocument({ request: preview, blobUrl });
      } catch (err) {
        if (!controller.signal.aborted) setPreviewDocument({ request: preview, error: err instanceof Error ? err.message : 'Bulletin indisponible.' });
      }
    })();
    return () => {
      controller.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [preview]);

  // --- Aperçu / impression ---
  const openPreview = (title: string, params: Record<string, string>, expectedCount = 1) => {
    const search = new URLSearchParams({ period, ...params });
    setPreview({ title, expectedCount, url: `/api/bulletins/render?${search.toString()}` });
  };

  const openDemo = () => {
    setPreview({
      title: 'Bulletin — élève fictif (test de rendu)',
      expectedCount: 1,
      url: `/api/bulletins/render?demo=1&period=${period}`,
    });
  };

  const openClassPreview = () => {
    if (!data?.class) return;
    openPreview(`${data.documentLabel} — ${data.class.name} (toute la classe)`, {
      classId: data.class.id,
      ...(data.academicYear ? { academicYearId: data.academicYear.id } : {}),
    }, data.students.length);
  };

  const openStudentPreview = (student: StudentRow) => {
    if (!data?.class) return;
    const name = `${student.lastName} ${student.firstName}`.trim() || student.matricule;
    openPreview(`${data.documentLabel} — ${name}`, {
      classId: data.class.id,
      studentId: student.id,
      ...(data.academicYear ? { academicYearId: data.academicYear.id } : {}),
    });
  };

  const openSelectionPreview = () => {
    if (!data?.class || selectedIds.length === 0) return;
    openPreview(`${data.documentLabel} — ${selectedIds.length} élève(s) sélectionné(s)`, {
      classId: data.class.id,
      studentIds: selectedIds.join(','),
      ...(data.academicYear ? { academicYearId: data.academicYear.id } : {}),
    }, selectedIds.length);
  };

  const toggleSelected = (studentId: string) => {
    setSelectedIds((current) =>
      current.includes(studentId)
        ? current.filter((id) => id !== studentId)
        : [...current, studentId],
    );
  };

  const toggleSelectAll = () => {
    if (!data) return;
    const allIds = data.students.map((student) => student.id);
    setSelectedIds((current) => (current.length === allIds.length ? [] : allIds));
  };

  // --- Configuration globale du bulletin (tous les élèves) ---
  const openConfig = () => {
    setConfigError(null);
    setNotice(null);
    const cfg = data?.config;
    const subjectModes: ConfigFormState['subjectModes'] = {};
    const subjectTexts: ConfigFormState['subjectTexts'] = {};
    for (const subject of BULLETIN_SUBJECTS) {
      subjectModes[subject.id] =
        (cfg?.subjectAppreciationModes?.[subject.id] as AppreciationMode | undefined) || '';
      subjectTexts[subject.id] = cfg?.subjectAppreciations?.[subject.id] || '';
    }
    setConfigForm({
      defaultAppreciationMode: (cfg?.defaultAppreciationMode || 'auto') as AppreciationMode,
      subjectModes,
      subjectTexts,
      defaultDistinction: cfg?.defaultDistinction || '',
      generalAppreciationMode: (cfg?.generalAppreciationMode || 'auto') as AppreciationMode,
      generalAppreciation: cfg?.generalAppreciation || '',
      lieuEdition: cfg?.lieuEdition || '',
      dateEdition: cfg?.dateEdition || '',
    });
    setConfigOpen(true);
  };

  const closeConfig = () => {
    if (savingConfig) return;
    setConfigOpen(false);
    setConfigForm(null);
    setConfigError(null);
  };

  const saveConfig = async () => {
    if (!data?.class || !configForm || savingConfig) return;
    setSavingConfig(true);
    setConfigError(null);
    try {
      const response = await fetch('/api/admin/bulletin-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId: data.class.id,
          academicYearId: data.academicYear?.id,
          period,
          config: {
            defaultAppreciationMode: configForm.defaultAppreciationMode,
            subjectAppreciationModes: Object.fromEntries(
              Object.entries(configForm.subjectModes).filter(([, mode]) => mode !== ''),
            ),
            subjectAppreciations: Object.fromEntries(
              Object.entries(configForm.subjectTexts).filter(([, text]) => text.trim() !== ''),
            ),
            defaultDistinction: configForm.defaultDistinction || null,
            generalAppreciationMode: configForm.generalAppreciationMode,
            generalAppreciation: configForm.generalAppreciation,
            lieuEdition: configForm.lieuEdition,
            dateEdition: configForm.dateEdition,
          },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.success) {
        setConfigError(payload?.message || `Enregistrement impossible (HTTP ${response.status}).`);
        return;
      }
      setConfigOpen(false);
      setConfigForm(null);
      setNotice(payload.message || 'Configuration du bulletin enregistrée.');
      await loadData();
    } catch (err: any) {
      setConfigError(err?.message || 'Enregistrement impossible.');
    } finally {
      setSavingConfig(false);
    }
  };

  useEffect(() => {
    setPrintError(undefined);
    return () => {
      printSheet.current?.remove();
      printSheet.current = null;
      delete document.body.dataset.albayaanBulletinPrint;
    };
  }, [previewBlobUrl]);

  const preparePrint = async (frame: HTMLIFrameElement) => {
    if (!preview || !previewBlobUrl || frame !== printFrame.current) return;
    printSheet.current?.remove();
    delete document.body.dataset.albayaanBulletinPrint;
    setPrintReadyUrl(undefined);
    setPrintError(undefined);
    try {
      const sheet = frame.contentDocument && prepareBulletinPrint(frame.contentDocument, document, preview.expectedCount);
      if (!sheet) throw new Error('Aperçu indisponible.');
      printSheet.current = sheet.host;
      await sheet.ready;
      if (printSheet.current !== sheet.host || !sheet.host.isConnected) return;
      document.body.dataset.albayaanBulletinPrint = 'true';
      setPrintReadyUrl(previewBlobUrl);
    } catch {
      setPrintError("L’aperçu ne contient pas tous les bulletins attendus. Actualisez la liste puis réessayez.");
    }
  };

  const printPreview = () => {
    if (!printReady || !printSheet.current?.isConnected) return;
    if (typeof window.print !== 'function') {
      setPrintError("L’impression n’est pas disponible dans ce navigateur.");
      return;
    }
    window.print();
  };

  // --- Saisie des notes ---
  const openEditor = (student: StudentRow) => {
    setEntryError(null);
    setNotice(null);
    const grades: EntryFormState['grades'] = {};
    for (const subject of BULLETIN_SUBJECTS) {
      const values = student.grades?.[subject.id];
      grades[subject.id] = {
        inter1: numToStr(values?.inter1),
        inter2: numToStr(values?.inter2),
        inter3: numToStr(values?.inter3),
        dev: numToStr(values?.dev),
        compo: numToStr(values?.compo),
        appreciationMode: (values?.appreciationMode || 'inherit') as AppreciationChoice,
        appreciation: values?.appreciation && values.appreciation.trim() ? values.appreciation : '',
      };
    }
    const summary = student.summary;
    setEntryForm({
      grades,
      retards: numToStr(summary?.retards),
      absences: numToStr(summary?.absences),
      sanctions: summary?.sanctions || '',
      observations: summary?.observations || '',
      travail: summary?.travail || '',
      conduite: summary?.conduite || '',
      assiduite: summary?.assiduite || '',
      lieuEdition: summary?.lieuEdition || '',
      dateEdition: summary?.dateEdition || '',
      distinction: summary?.distinction || 'inherit',
      generalAppreciationMode: (summary?.generalAppreciationMode || 'inherit') as AppreciationChoice,
      generalAppreciation: summary?.generalAppreciation || '',
    });
    setEditing(student);
  };

  const closeEditor = () => {
    if (saving) return;
    setEditing(null);
    setEntryForm(null);
    setEntryError(null);
  };

  const updateGradeCell = (
    subjectId: string,
    field: 'inter1' | 'inter2' | 'inter3' | 'dev' | 'compo',
    value: string,
  ) => {
    setEntryForm((current) =>
      current
        ? {
            ...current,
            grades: { ...current.grades, [subjectId]: { ...current.grades[subjectId], [field]: value } },
          }
        : current,
    );
  };

  const updateSubjectAppreciation = (
    subjectId: string,
    patch: { appreciationMode?: AppreciationChoice; appreciation?: string },
  ) => {
    setEntryForm((current) =>
      current
        ? {
            ...current,
            grades: { ...current.grades, [subjectId]: { ...current.grades[subjectId], ...patch } },
          }
        : current,
    );
  };

  const setAllAppreciationModes = (mode: AppreciationChoice) => {
    setEntryForm((current) => {
      if (!current) return current;
      const grades: EntryFormState['grades'] = {};
      for (const subject of BULLETIN_SUBJECTS) {
        grades[subject.id] = { ...current.grades[subject.id], appreciationMode: mode };
      }
      return { ...current, grades };
    });
  };

  const saveEntry = async () => {
    if (!editing || !entryForm || !data?.class || saving) return;
    setSaving(true);
    setEntryError(null);
    try {
      const response = await fetch('/api/admin/bulletins', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...await getSessionHeaders() },
        body: JSON.stringify({
          classId: data.class.id,
          academicYearId: data.academicYear?.id,
          period,
          studentId: editing.id,
          grades: entryForm.grades,
          summary: {
            retards: entryForm.retards,
            absences: entryForm.absences,
            sanctions: entryForm.sanctions,
            observations: entryForm.observations,
            travail: entryForm.travail,
            conduite: entryForm.conduite,
            assiduite: entryForm.assiduite,
            lieuEdition: entryForm.lieuEdition,
            dateEdition: entryForm.dateEdition,
            distinction: entryForm.distinction || null,
            generalAppreciationMode: entryForm.generalAppreciationMode,
            generalAppreciation: entryForm.generalAppreciation,
          },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.success) {
        setEntryError(payload?.message || `Enregistrement impossible (HTTP ${response.status}).`);
        return;
      }
      setEditing(null);
      setEntryForm(null);
      setNotice(payload.message || 'Notes du bulletin enregistrées.');
      await loadData();
    } catch (err: any) {
      setEntryError(err?.message || 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };


  const stats = data?.classStats;
  const selectedClass = classes.find((cls) => cls.id === selectedClassId);

  return (
    <div className="space-y-5">
      {/* En-tête : classe, période, actions */}
      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold text-slate-900">
              Bulletins officiels — {BULLETIN_PERIODS[period].documentLabel.replace('Bulletin du ', '')}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Modèle officiel AL-BAYAAN (design, logo et mise en page inchangés). Les moyennes,
              appréciations et distinctions sont calculées par le bulletin à partir des notes
              saisies — et l’administration peut tout ajuster (« Saisir les notes ») : notes,
              appréciations par matière (automatiques, personnalisées ou vides pour écriture
              manuscrite), distinction, vie scolaire.
            </p>
            <div className="mt-3 flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <label className="block min-w-0">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Classe
                </span>
                <select
                  value={selectedClassId}
                  onChange={(event) => setSelectedClassId(event.target.value)}
                  disabled={loadingClasses}
                  className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 sm:w-auto sm:min-w-[240px] bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                >
                  {loadingClasses ? <option>Chargement…</option> : null}
                  {!loadingClasses && classes.length === 0 ? <option>Aucune classe</option> : null}
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                      {yearNameOf(cls) ? ` — ${yearNameOf(cls)}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block min-w-0">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Période
                </span>
                <select
                  value={period}
                  onChange={(event) => setPeriod(event.target.value as BulletinPeriodKey)}
                  className="min-h-11 w-full rounded-lg sm:w-auto border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                >
                  {(Object.keys(BULLETIN_PERIODS) as BulletinPeriodKey[]).map((key) => (
                    <option key={key} value={key}>
                      {BULLETIN_PERIODS[key].documentLabel}
                    </option>
                  ))}
                </select>
              </label>
              {data?.academicYear ? (
                <p className="pb-2 text-xs text-slate-500">
                  Année scolaire <span className="font-semibold text-slate-700">{data.academicYear.name}</span>
                  {selectedClass ? ` · ${selectedClass.name}` : ''}
                </p>
              ) : null}
            </div>
            {data?.config ? (
              <p className="mt-2 text-xs text-slate-500">
                Configuration du bulletin :{' '}
                <span className="font-semibold text-slate-700">
                  {data.config.defaultAppreciationMode === 'blank'
                    ? 'appréciations manuscrites'
                    : data.config.defaultAppreciationMode === 'custom'
                      ? 'appréciations personnalisées'
                      : 'appréciations automatiques'}
                </span>
                {' · '}distinction{' '}
                <span className="font-semibold text-slate-700">
                  {data.config.defaultDistinction
                    ? ({
                        none: 'aucune',
                        hon: "tableau d'honneur",
                        enc: 'encouragements',
                        fel: 'félicitations',
                      } as Record<string, string>)[data.config.defaultDistinction] ||
                      data.config.defaultDistinction
                    : 'calculée'}
                </span>
                {' · '}moyenne{' '}
                <span className="font-semibold text-slate-700">
                  {data.config.generalAppreciationMode === 'blank'
                    ? 'manuscrite'
                    : data.config.generalAppreciationMode === 'custom'
                      ? 'texte commun'
                      : 'automatique'}
                </span>
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openConfig}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              <Settings size={14} />
              Configuration du bulletin
            </button>
            <button
              type="button"
              onClick={openDemo}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Eye size={14} />
              Élève fictif (test)
            </button>
            <button
              type="button"
              onClick={openSelectionPreview}
              disabled={selectedIds.length === 0}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer size={14} />
              Imprimer la sélection ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={openClassPreview}
              disabled={!data?.students?.length}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer size={16} />
              Bulletins de la classe (PDF)
            </button>
          </div>
        </div>
      </div>

      {notice && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      )}
      {data?.migrationRequired && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>{data.message}</span>
        </div>
      )}
      {data?.overridesMigrationRequired && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>{data.overridesMessage}</span>
        </div>
      )}
      {data?.settingsMigrationRequired && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>{data.settingsMessage}</span>
        </div>
      )}

      {/* Statistiques de la classe */}
      {data && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatBox label="Élèves (effectif)" value={String(stats?.effectif ?? data.students.length)} icon={<Users size={18} />} />
          <StatBox label="Moyenne de la classe" value={formatAverage(stats?.moyenneClasse)} icon={<FileText size={18} />} />
          <StatBox label="Plus forte moyenne" value={formatAverage(stats?.plusForte)} icon={<FileText size={18} />} />
          <StatBox label="Plus faible moyenne" value={formatAverage(stats?.plusFaible)} icon={<FileText size={18} />} />
        </div>
      )}


      {/* Liste des élèves */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="max-w-full overflow-x-auto overscroll-x-contain" role="region" aria-label="Tableau des bulletins" tabIndex={0}>
          <table className="min-w-full divide-y divide-slate-100">
            <thead className="bg-slate-50">
              <tr>
                <th className="w-10 px-3 py-3 text-center">
                  <input
                    type="checkbox"
                    aria-label="Sélectionner tous les élèves"
                    checked={Boolean(data?.students?.length) && selectedIds.length === data?.students?.length}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 cursor-pointer accent-emerald-700"
                  />
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Élève</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Matricule</th>
                <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-slate-500">Moyenne /20</th>
                <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-slate-500">Rang</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 bg-white">
              {loadingData ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    <Loader2 size={18} className="mx-auto mb-2 animate-spin" />
                    Chargement des bulletins…
                  </td>
                </tr>
              ) : !data || data.students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    Aucun élève inscrit dans cette classe
                    {data?.academicYear ? ` pour l’année ${data.academicYear.name}` : ''}.
                  </td>
                </tr>
              ) : (
                data.students.map((student) => (
                  <tr
                    key={student.id}
                    className={selectedIds.includes(student.id) ? 'bg-emerald-50/50' : 'hover:bg-emerald-50/30'}
                  >
                    <td className="px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Sélectionner ${student.lastName} ${student.firstName}`}
                        checked={selectedIds.includes(student.id)}
                        onChange={() => toggleSelected(student.id)}
                        className="h-4 w-4 cursor-pointer accent-emerald-700"
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-slate-900">
                      {student.lastName} {student.firstName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">
                      {student.matricule || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-center text-sm font-bold text-emerald-800">
                      {student.missingSubjects?.length ? (
                      <span className="text-amber-800">{student.provisionalAverage == null ? 'Incomplet' : formatAverage(student.provisionalAverage) + ' · provisoire'}</span>
                    ) : formatAverage(student.moyenne)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-center text-sm text-slate-700">
                      {student.missingSubjects?.length ? 'Non classé' : student.rang ? <>{student.rang}{student.rankTied && <> <span aria-label="Ex æquo" title="Ex æquo">=</span></>}</> : '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditor(student)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                        >
                          <Pencil size={14} />
                          Saisir les notes
                        </button>
                        <button
                          type="button"
                          onClick={() => openStudentPreview(student)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                        >
                          <Printer size={14} />
                          Bulletin (PDF)
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>


      {/* Modale de saisie des notes */}
      {editing && entryForm && data?.class && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-1.5 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Notes du bulletin de ${editing.lastName} ${editing.firstName}`}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeEditor();
          }}
        >
          <div className="flex max-h-[calc(100dvh-0.75rem)] w-full sm:max-h-[94dvh] max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:rounded-3xl">
            <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-100 p-3 sm:gap-3 sm:p-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Modifier le bulletin — {editing.lastName} {editing.firstName}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {data.documentLabel} · {data.class.name}
                  {data.academicYear ? ` · ${data.academicYear.name}` : ''} · notes sur 20.
                </p>
                  {!!editing.missingSubjects?.length && <p className="mt-2 text-xs text-amber-800">
                    Notes manquantes : {BULLETIN_SUBJECTS.filter(s => editing.missingSubjects?.includes(s.id)).map(s => s.abbr || s.name).join(', ')}.
                    La moyenne provisoire utilise les notes disponibles. Le rang reste en attente.
                  </p>}
              </div>
              <button
                type="button"
                onClick={closeEditor}
                disabled={saving}
                aria-label="Fermer"
                className="flex h-11 w-11 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5">
              {isSixthGradeBulletin(data.class.name) && (
                <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  PCT et EPS : si une seule interrogation a eu lieu, saisissez sa note une fois.
                  Le bulletin la reporte dans les trois cases. Les autres notes restent inchangées.
                </p>
              )}
              <p className="mb-2 text-xs text-slate-600 sm:hidden">Faites glisser le tableau pour voir toutes les notes.</p>
              <div className="max-w-full overflow-x-auto overscroll-x-contain rounded-2xl border border-slate-200" role="region" aria-label="Notes par matière, défilement horizontal" tabIndex={0}>
                <table className="min-w-full divide-y divide-slate-100">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Matière</th>
                      <th className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Int. 1</th>
                      <th className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Int. 2</th>
                      <th className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Int. 3</th>
                      <th className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Dev.</th>
                      <th className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Compo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 bg-white">
                    {BULLETIN_SUBJECTS.map((subject) => (
                      <tr key={subject.id} className={subject.group === 'opt' ? 'bg-amber-50/40' : undefined}>
                        <td className="px-3 py-2 text-sm font-medium text-slate-800">
                          {subject.name}
                          {subject.abbr ? (
                            <span className="ml-1 text-[10px] font-semibold text-amber-700">({subject.abbr})</span>
                          ) : null}
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            {subject.group === 'opt' ? 'facultative' : `coef ${subject.coef}`}
                          </span>
                        </td>
                        {(['inter1', 'inter2', 'inter3', 'dev', 'compo'] as const).map((field) => (
                          <td key={field} className="px-1.5 py-1.5">
                            <input
                              type="number"
                              min={0}
                              max={20}
                              step={0.01}
                              inputMode="decimal"
                              value={entryForm.grades[subject.id]?.[field] ?? ''}
                              onChange={(event) => updateGradeCell(subject.id, field, event.target.value)}
                              aria-label={`${subject.name} ${field}`}
                              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>


              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    Appréciations par matière (contrôle du bulletin)
                  </h4>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAllAppreciationModes('inherit')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      Selon la configuration
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllAppreciationModes('auto')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      Tout automatique
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllAppreciationModes('blank')}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                    >
                      Tout laisser vide (manuscrit)
                    </button>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Par défaut chaque matière suit la <strong>configuration du bulletin</strong>
                  (bouton en haut de la page). Ici, vous pouvez surcharger élève par élève :
                  appréciation calculée, texte de votre choix, ou case laissée vide pour être
                  remplie à la main.
                </p>
                <div className="mt-3 space-y-2">
                  {BULLETIN_SUBJECTS.map((subject) => {
                    const values = entryForm.grades[subject.id];
                    const mode = values?.appreciationMode || 'inherit';
                    return (
                      <div
                        key={subject.id}
                        className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_230px_minmax(0,1fr)]"
                      >
                        <span className="text-sm text-slate-800">
                          {subject.name}
                          {subject.abbr ? (
                            <span className="ml-1 text-[10px] font-semibold text-amber-700">({subject.abbr})</span>
                          ) : null}
                        </span>
                        <select
                          value={mode}
                          onChange={(event) =>
                            updateSubjectAppreciation(subject.id, {
                              appreciationMode: event.target.value as AppreciationChoice,
                            })
                          }
                          aria-label={`Mode d’appréciation — ${subject.name}`}
                          className={inputClass}
                        >
                          {APPRECIATION_CHOICE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        {mode === 'custom' ? (
                          <input
                            type="text"
                            value={values?.appreciation || ''}
                            onChange={(event) =>
                              updateSubjectAppreciation(subject.id, { appreciation: event.target.value })
                            }
                            placeholder="Ex. Bon travail, élève sérieux…"
                            aria-label={`Appréciation personnalisée — ${subject.name}`}
                            className={inputClass}
                          />
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {mode === 'blank'
                              ? 'Case vide sur le bulletin (écriture manuscrite)'
                              : mode === 'auto'
                                ? 'Calculée automatiquement'
                                : 'Suit la configuration du bulletin'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <h4 className="mt-5 text-sm font-bold text-slate-900">
                Vie scolaire, distinction & appréciation générale
              </h4>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Distinction (conseil des professeurs)
                  </span>
                  <select
                    value={entryForm.distinction}
                    onChange={(event) =>
                      setEntryForm((current) =>
                        current ? { ...current, distinction: event.target.value } : current,
                      )
                    }
                    className={inputClass}
                  >
                    {DISTINCTION_CHOICE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Appréciation de la moyenne générale
                  </span>
                  <select
                    value={entryForm.generalAppreciationMode}
                    onChange={(event) =>
                      setEntryForm((current) =>
                        current
                          ? {
                              ...current,
                              generalAppreciationMode: event.target.value as AppreciationChoice,
                            }
                          : current,
                      )
                    }
                    className={inputClass}
                  >
                    {APPRECIATION_CHOICE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                {entryForm.generalAppreciationMode === 'custom' && (
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Texte de l’appréciation de la moyenne
                    </span>
                    <input
                      type="text"
                      value={entryForm.generalAppreciation}
                      onChange={(event) =>
                        setEntryForm((current) =>
                          current ? { ...current, generalAppreciation: event.target.value } : current,
                        )
                      }
                      placeholder="Ex. Trimestre satisfaisant, poursuivez vos efforts."
                      className={inputClass}
                    />
                  </label>
                )}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {SUMMARY_FIELDS.map((field) => (
                  <label key={field.key} className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {field.label}
                    </span>
                    <input
                      type={field.type || 'text'}
                      value={entryForm[field.key]}
                      onChange={(event) =>
                        setEntryForm((current) =>
                          current ? { ...current, [field.key]: event.target.value } : current,
                        )
                      }
                      className={inputClass}
                    />
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Le rang (matière et général), la moyenne de classe, la plus forte / plus faible
                moyenne, les appréciations et les distinctions sont calculés automatiquement —
                sauf ceux que vous imposez ci-dessus. Toute modification est répercutée sur tous les
                bulletins générés (élève, sélection, classe, espace enseignant).
              </p>
              {entryError && (
                <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {entryError}
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 p-2.5 sm:gap-3 sm:p-4">
              <button
                type="button"
                onClick={closeEditor}
                disabled={saving}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={saveEntry}
                disabled={saving}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                Enregistrer les notes
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Modale — Configuration globale du bulletin (tous les élèves) */}
      {configOpen && configForm && data?.class && (
        <div
          className="fixed inset-0 z-[74] flex items-center justify-center bg-slate-950/80 p-1.5 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Configuration du bulletin"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeConfig();
          }}
        >
          <div className="flex max-h-[calc(100dvh-0.75rem)] w-full sm:max-h-[94dvh] max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:rounded-3xl">
            <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-100 p-3 sm:gap-3 sm:p-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Configuration du bulletin</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {data.documentLabel} · {data.class.name}
                  {data.academicYear ? ` · ${data.academicYear.name}` : ''} — réglages enregistrés
                  une seule fois et appliqués à <strong>tous les bulletins</strong> de la classe.
                  Les réglages individuels (par élève) restent prioritaires.
                </p>
              </div>
              <button
                type="button"
                onClick={closeConfig}
                disabled={savingConfig}
                aria-label="Fermer"
                className="flex h-11 w-11 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5">
              <h4 className="text-sm font-bold text-slate-900">Appréciations des matières</h4>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Réglage global (toutes les matières)
                  </span>
                  <select
                    value={configForm.defaultAppreciationMode}
                    onChange={(event) =>
                      setConfigForm((current) =>
                        current
                          ? { ...current, defaultAppreciationMode: event.target.value as AppreciationMode }
                          : current,
                      )
                    }
                    className={inputClass}
                  >
                    {CONFIG_APPRECIATION_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Choisissez si les appréciations des matières sont remplies automatiquement par le
                système ou laissées vides pour être écrites à la main (au bic). Vous pouvez
                surcharger matière par matière ci-dessous.
              </p>

              <div className="mt-3 space-y-2">
                {BULLETIN_SUBJECTS.map((subject) => {
                  const mode = configForm.subjectModes[subject.id] || '';
                  return (
                    <div
                      key={subject.id}
                      className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_210px_minmax(0,1fr)]"
                    >
                      <span className="text-sm text-slate-800">
                        {subject.name}
                        {subject.abbr ? (
                          <span className="ml-1 text-[10px] font-semibold text-amber-700">({subject.abbr})</span>
                        ) : null}
                      </span>
                      <select
                        value={mode}
                        onChange={(event) =>
                          setConfigForm((current) =>
                            current
                              ? {
                                  ...current,
                                  subjectModes: {
                                    ...current.subjectModes,
                                    [subject.id]: event.target.value as '' | AppreciationMode,
                                  },
                                }
                              : current,
                          )
                        }
                        aria-label={`Mode d’appréciation global — ${subject.name}`}
                        className={inputClass}
                      >
                        {CONFIG_SUBJECT_MODE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      {mode === 'custom' ? (
                        <input
                          type="text"
                          value={configForm.subjectTexts[subject.id] || ''}
                          onChange={(event) =>
                            setConfigForm((current) =>
                              current
                                ? {
                                    ...current,
                                    subjectTexts: {
                                      ...current.subjectTexts,
                                      [subject.id]: event.target.value,
                                    },
                                  }
                                : current,
                            )
                          }
                          placeholder="Texte affiché pour tous les élèves…"
                          aria-label={`Texte d’appréciation global — ${subject.name}`}
                          className={inputClass}
                        />
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {mode === ''
                            ? 'Suit le réglage global'
                            : mode === 'blank'
                              ? 'Case vide sur tous les bulletins'
                              : 'Calculée automatiquement pour tous'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <h4 className="mt-5 text-sm font-bold text-slate-900">
                Distinction & appréciation générale
              </h4>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Distinction par défaut (tous les bulletins)
                  </span>
                  <select
                    value={configForm.defaultDistinction}
                    onChange={(event) =>
                      setConfigForm((current) =>
                        current ? { ...current, defaultDistinction: event.target.value } : current,
                      )
                    }
                    className={inputClass}
                  >
                    {CONFIG_DISTINCTION_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Appréciation de la moyenne générale
                  </span>
                  <select
                    value={configForm.generalAppreciationMode}
                    onChange={(event) =>
                      setConfigForm((current) =>
                        current
                          ? {
                              ...current,
                              generalAppreciationMode: event.target.value as AppreciationMode,
                            }
                          : current,
                      )
                    }
                    className={inputClass}
                  >
                    {CONFIG_GENERAL_APPRECIATION_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                {configForm.generalAppreciationMode === 'custom' && (
                  <label className="block sm:col-span-2">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Texte de l’appréciation de la moyenne (identique pour tous)
                    </span>
                    <input
                      type="text"
                      value={configForm.generalAppreciation}
                      onChange={(event) =>
                        setConfigForm((current) =>
                          current ? { ...current, generalAppreciation: event.target.value } : current,
                        )
                      }
                      placeholder="Ex. Trimestre satisfaisant, poursuivez vos efforts."
                      className={inputClass}
                    />
                  </label>
                )}
              </div>

              <h4 className="mt-5 text-sm font-bold text-slate-900">Édition par défaut</h4>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Fait à (si l’élève n’a pas de valeur)
                  </span>
                  <input
                    type="text"
                    value={configForm.lieuEdition}
                    onChange={(event) =>
                      setConfigForm((current) =>
                        current ? { ...current, lieuEdition: event.target.value } : current,
                      )
                    }
                    placeholder="Ex. Lomé"
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Le (si l’élève n’a pas de valeur)
                  </span>
                  <input
                    type="text"
                    value={configForm.dateEdition}
                    onChange={(event) =>
                      setConfigForm((current) =>
                        current ? { ...current, dateEdition: event.target.value } : current,
                      )
                    }
                    placeholder="Ex. 20/12/2026"
                    className={inputClass}
                  />
                </label>
              </div>

              {configError && (
                <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {configError}
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 p-2.5 sm:gap-3 sm:p-4">
              <button
                type="button"
                onClick={closeConfig}
                disabled={savingConfig}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={saveConfig}
                disabled={savingConfig}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {savingConfig ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                Enregistrer la configuration
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Aperçu / impression du bulletin officiel */}
      {preview && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/85 p-1.5 backdrop-blur-sm sm:p-3"
          role="dialog"
          aria-modal="true"
          aria-label={preview.title}
        >
          <div className="flex h-[calc(100dvh-0.75rem)] w-full sm:h-[94dvh] max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:rounded-3xl">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-2.5 sm:gap-3 sm:p-4">
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                  {preview.title}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {preview.expectedCount > 1
                      ? (printReady ? <>{preview.expectedCount} bulletins, une page par élève. Dans la fenêtre d’impression, gardez « Toutes les pages ».</> : <>Préparation de {preview.expectedCount} bulletins…</>)
                      : <>Choisissez une imprimante ou « Enregistrer au format PDF » dans la fenêtre d’impression.</>}
                </p>
              </div>
              <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto sm:gap-2">
                {previewBlobUrl && !inAndroidApp && <a
                  href={previewBlobUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <ExternalLink size={14} />
                  Nouvel onglet
                </a>}
                {nativePrint && printReady ? (
                  <a
                    href={ANDROID_SYSTEM_PRINT_PATH}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    <Printer size={16} aria-hidden="true" /> Imprimer / PDF
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={printPreview}
                    disabled={!printReady || inAndroidApp}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <Printer size={16} aria-hidden="true" /> Imprimer / PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  aria-label="Fermer"
                  className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            {inAndroidApp && !nativePrint && <p role="status" className="px-3 py-2 text-xs text-slate-700">
              Mettez à jour l’application AL-BAYAAN pour imprimer ou enregistrer ce bulletin en PDF.
            </p>}
            {printError && <p role="alert" className="px-3 py-2 text-xs text-red-700">{printError}</p>}
            {previewBlobUrl ? <iframe
              key={previewBlobUrl}
              ref={printFrame}
              onLoad={event => void preparePrint(event.currentTarget)}
              src={previewBlobUrl}
              title={preview.title}
              className="w-full flex-1 border-0 bg-slate-200"
              style={{ minHeight: 0 }}
            /> : <p role={previewError ? 'alert' : 'status'} className="p-6 text-sm text-slate-700">{previewError || 'Chargement du bulletin…'}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function StatBox({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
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

