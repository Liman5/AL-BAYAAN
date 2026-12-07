'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Briefcase,
  Eye,
  FileDown,
  GraduationCap,
  IdCard,
  Loader2,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { IdCardBack, IdCardFront } from '@/components/staff-cards/id-card';
import { useIdCardPrint } from '@/components/staff-cards/id-card-print';
import {
  buildBadgesPdf,
  qrCardDataUrl,
  qrPreviewDataUrl,
  type BadgePdfEntry,
} from '@/components/admin/badge-pdf';
import {
  buildFlatCardsPdf,
  downloadBlob,
  flatPdfFilename,
} from '@/lib/cardPdfExport';
import { formatAcademicYearLabel, type StaffCardPerson } from '@/lib/staffCards';

// ============================================================
// AL-BAYAAN — Module « Badge personnel »
//
// Le badge n'est plus un document séparé : pour tout membre du
// personnel qui possède une **carte d'identité**, le QR réel du
// badge (token opaque, inchangé) est imprimé dans l'emplacement
// prévu au VERSO de la carte. Le recto et le verso sont donc la
// carte d'identité existante (aucune modification de design).
//
// Les profils sans carte d'identité (comptes administration sans
// fiche, etc.) conservent temporairement l'ancien badge et
// affichent un message explicite.
//
// Impression : réutilise l'impression des cartes (A4, 4 personnes
// par page, une ligne = recto + verso).
// ============================================================

interface StaffBadgeRow {
  userId: string;
  staffType: 'teacher' | 'admin';
  staffProfileId: string;
  matricule: string;
  firstName: string;
  lastName: string;
  roleLabel: string;
  status: string;
  badge: {
    id: string;
    status: 'active' | 'revoked' | 'replaced';
    issuedAt: string | null;
    printedCount: number;
    tokenPrefix: string;
    token: string | null;
  } | null;
}

interface StaffBadgesResponse {
  staff: StaffBadgeRow[];
  stats: {
    total: number;
    teachers: number;
    admins: number;
    withActiveBadge: number;
    withoutBadge: number;
  };
  academicYearName: string | null;
  schoolName: string;
}

interface BadgePreview {
  dataUrl: string;
  entry: BadgePdfEntry;
}

type Notice = { type: 'success' | 'error' | 'info'; text: string } | null;

export default function StaffBadgesModule() {
  const [rows, setRows] = useState<StaffBadgeRow[]>([]);
  const [cards, setCards] = useState<StaffCardPerson[]>([]);
  const [qrByProfile, setQrByProfile] = useState<Record<string, string>>({});
  const [stats, setStats] = useState<StaffBadgesResponse['stats']>({
    total: 0,
    teachers: 0,
    admins: 0,
    withActiveBadge: 0,
    withoutBadge: 0,
  });
  const [schoolName, setSchoolName] = useState('AL-BAYAAN');
  const [academicYearName, setAcademicYearName] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [preview, setPreview] = useState<BadgePreview | null>(null);
  const [cardPreviewUserId, setCardPreviewUserId] = useState<string | null>(null);

  const { printCards, printPortal } = useIdCardPrint(
    qrByProfile,
    formatAcademicYearLabel(academicYearName),
  );

  /** Carte d'identité par utilisateur (uniquement si elle a un numéro d'ID). */
  const cardByUser = useMemo(() => {
    const map = new Map<string, StaffCardPerson>();
    for (const person of cards) {
      if (!person.userId || !person.idNumber) continue;
      map.set(person.userId, person);
    }
    return map;
  }, [cards]);

  const rowByUser = useMemo(() => {
    const map = new Map<string, StaffBadgeRow>();
    for (const row of rows) map.set(row.userId, row);
    return map;
  }, [rows]);

  /** Membres avec carte + badge actif → imprimables en carte d'identité. */
  const printableCards = useMemo(
    () =>
      rows
        .filter((row) => row.badge?.status === 'active' && Boolean(row.badge.token))
        .map((row) => cardByUser.get(row.userId))
        .filter((person): person is StaffCardPerson => Boolean(person)),
    [rows, cardByUser],
  );

  /** Membres sans carte d'identité → conservent l'ancien badge. */
  const legacyRows = useMemo(
    () => rows.filter((row) => !cardByUser.has(row.userId)),
    [rows, cardByUser],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ staffType: typeFilter, status: statusFilter });
      if (search.trim()) params.set('search', search.trim());

      const [badgesResponse, cardsResponse] = await Promise.all([
        fetch(`/api/admin/staff-badges?${params.toString()}`, { cache: 'no-store' }),
        fetch('/api/admin/staff-cards', { cache: 'no-store' }),
      ]);

      const badgesPayload = await badgesResponse.json();
      if (!badgesResponse.ok || !badgesPayload?.success) {
        setNotice({ type: 'error', text: badgesPayload?.message || 'Chargement impossible.' });
        setRows([]);
        return;
      }

      const data = badgesPayload.data as StaffBadgesResponse;
      const staffRows = data.staff || [];
      setRows(staffRows);
      setStats(data.stats);
      setSchoolName(data.schoolName || 'AL-BAYAAN');
      setAcademicYearName(data.academicYearName);

      const cardsPayload = await cardsResponse.json();
      const people: StaffCardPerson[] = cardsPayload?.success
        ? (cardsPayload.data.people as StaffCardPerson[])
        : [];
      setCards(people);

      const byUser = new Map<string, StaffCardPerson>();
      for (const person of people) {
        if (person.userId && person.idNumber) byUser.set(person.userId, person);
      }

      // Le QR réel du badge (même token, même contenu) est rendu pour le verso.
      const qrMap: Record<string, string> = {};
      for (const row of staffRows) {
        const person = byUser.get(row.userId);
        const token = row.badge?.status === 'active' ? row.badge.token : null;
        if (!person || !token) continue;
        try {
          qrMap[person.profileId] = await qrCardDataUrl(token);
        } catch {
          // Un QR illisible n'empêche pas l'affichage de la carte.
        }
      }
      setQrByProfile(qrMap);
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erreur réseau.',
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleRow = (userId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };


  const markPrinted = useCallback(async (badgeIds: string[]) => {
    if (badgeIds.length === 0) return;
    await fetch('/api/admin/staff-badges', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark-printed', badgeIds }),
    }).catch(() => undefined);
  }, []);

  const handleGenerate = useCallback(async () => {
    if (busy || selected.size === 0) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch('/api/admin/staff-badges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: Array.from(selected) }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        setNotice({ type: 'error', text: payload?.message || 'Génération impossible.' });
        return;
      }
      setSelected(new Set());
      setNotice({ type: 'success', text: payload.message || 'QR généré.' });
      await load();
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erreur réseau.',
      });
    } finally {
      setBusy(false);
    }
  }, [busy, load, selected]);

  const handleRevoke = useCallback(
    async (row: StaffBadgeRow) => {
      if (!row.badge || busy) return;
      if (
        !window.confirm(
          `Révoquer le QR de ${row.firstName} ${row.lastName} ?\n\n` +
            'Le QR ne sera plus accepté par les terminaux après leur prochaine synchronisation.',
        )
      ) {
        return;
      }
      setBusy(true);
      try {
        const response = await fetch('/api/admin/staff-badges', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'revoke', badgeId: row.badge.id }),
        });
        const payload = await response.json();
        setNotice({
          type: payload?.success ? 'success' : 'error',
          text: payload?.message || 'Action terminée.',
        });
        await load();
      } finally {
        setBusy(false);
      }
    },
    [busy, load],
  );


  const handleRenew = useCallback(
    async (row: StaffBadgeRow) => {
      if (busy) return;
      const hasCard = cardByUser.has(row.userId);
      const message = hasCard
        ? `Régénérer le QR de ${row.firstName} ${row.lastName} ?\n\n` +
          'Un nouveau QR remplacera l’ancien au verso de sa carte d’identité. ' +
          'Les informations et la photo de la carte restent inchangées.'
        : `Générer un NOUVEAU badge pour ${row.firstName} ${row.lastName} ?\n\n` +
          'L’ancien badge sera remplacé et ne fonctionnera plus.';
      if (!window.confirm(message)) return;

      setBusy(true);
      try {
        const response = await fetch('/api/admin/staff-badges', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'renew', userId: row.userId }),
        });
        const payload = await response.json();
        setNotice({
          type: payload?.success ? 'success' : 'error',
          text: payload?.message || 'Action terminée.',
        });
        await load();
      } finally {
        setBusy(false);
      }
    },
    [busy, cardByUser, load],
  );

  /** Impression des cartes d'identité (recto + verso avec le QR). */
  const printCardList = useCallback(
    (people: StaffCardPerson[]) => {
      if (people.length === 0) {
        setNotice({
          type: 'info',
          text: 'Aucune carte à imprimer : choisissez des personnes ayant un QR actif.',
        });
        return;
      }
      printCards(people);
      void markPrinted(
        people
          .map((person) => rowByUser.get(person.userId)?.badge?.id)
          .filter((id): id is string => Boolean(id)),
      );
    },
    [markPrinted, printCards, rowByUser],
  );

  /**
   * Export PDF APLATI (600 dpi) des cartes : une image par face, texte,
   * photo, cadre et QR dessinés dans l'image. Les données ET les QR sont
   * rechargés depuis la base juste avant le rendu.
   */
  const exportFlatPdf = useCallback(
    async (people: StaffCardPerson[]) => {
      if (people.length === 0) {
        setNotice({ type: 'info', text: 'Aucune carte à exporter.' });
        return;
      }

      setBusy(true);
      setNotice(null);
      try {
        const params = new URLSearchParams({ staffType: typeFilter, status: statusFilter });
        const [badgesResponse, cardsResponse] = await Promise.all([
          fetch(`/api/admin/staff-badges?${params.toString()}`, { cache: 'no-store' }),
          fetch('/api/admin/staff-cards', { cache: 'no-store' }),
        ]);

        const badgesPayload = await badgesResponse.json();
        const cardsPayload = await cardsResponse.json();
        if (!cardsPayload?.success) {
          throw new Error(cardsPayload?.message || 'Cartes indisponibles.');
        }

        const freshPeople = (cardsPayload.data.people || []) as StaffCardPerson[];
        const byUser = new Map(freshPeople.map((person) => [person.userId, person]));

        const qrMap: Record<string, string> = {};
        for (const row of (badgesPayload?.data?.staff || []) as StaffBadgeRow[]) {
          const token = row.badge?.status === 'active' ? row.badge.token : null;
          const person = byUser.get(row.userId);
          if (!token || !person) continue;
          try {
            qrMap[person.profileId] = await qrCardDataUrl(token);
          } catch {
            // QR illisible : la carte est exportée sans QR.
          }
        }

        const entries = people.map((person) => {
          const fresh = byUser.get(person.userId) || person;
          return { person: fresh, qrDataUrl: qrMap[fresh.profileId] ?? null };
        });

        const result = await buildFlatCardsPdf(entries, {
          dpi: 600,
          withBacks: true,
          format: 'jpeg',
          quality: 0.95,
          academicYearLabel: formatAcademicYearLabel(
            badgesPayload?.data?.academicYearName ?? academicYearName,
          ),
        });

        if (!result.inspection.ok) {
          throw new Error(`Le PDF n’a pas pu être aplati (${result.inspection.details}).`);
        }

        downloadBlob(result.blob, flatPdfFilename('cartes-personnel-qr'));
        setNotice({
          type: 'success',
          text:
            `PDF aplati : ${result.faces} image(s) sur ${result.inspection.pages} page(s) — ` +
            `${result.inspection.details}.`,
        });
      } catch (error) {
        setNotice({
          type: 'error',
          text: error instanceof Error ? error.message : 'Export PDF impossible.',
        });
      } finally {
        setBusy(false);
      }
    },
    [statusFilter, typeFilter],
  );

  const selectedCards = useMemo(
    () =>
      Array.from(selected)
        .map((userId) => cardByUser.get(userId))
        .filter((person): person is StaffCardPerson => Boolean(person)),
    [selected, cardByUser],
  );

  const handlePrintSelectedCard = () => {
    if (selectedCards.length === 0) {
      setNotice({
        type: 'info',
        text: 'Sélectionnez une personne disposant d’une carte d’identité.',
      });
      return;
    }
    printCardList(selectedCards);
  };

  const handlePrintAllCards = () => printCardList(printableCards);


  const handleExportLegacyPdf = useCallback(async () => {
    if (busy) return;
    const source = legacyRows.filter(
      (row) =>
        row.badge?.status === 'active' &&
        Boolean(row.badge.token) &&
        (selected.size === 0 || selected.has(row.userId)),
    );
    if (source.length === 0) {
      setNotice({
        type: 'info',
        text: 'Aucun profil sans carte d’identité à imprimer en ancien badge.',
      });
      return;
    }

    setBusy(true);
    try {
      const entries: BadgePdfEntry[] = source.map((row) => ({
        token: row.badge?.token || '',
        firstName: row.firstName,
        lastName: row.lastName,
        matricule: row.matricule,
        className: row.roleLabel,
        photoUrl: null,
      }));

      const { pdf, printed, skipped } = await buildBadgesPdf(entries, {
        schoolName,
        academicYearName,
        includePhotos: false,
      });

      if (printed === 0) {
        setNotice({ type: 'error', text: 'Aucun badge valide à imprimer.' });
        return;
      }

      pdf.save(`badges-personnel-sans-carte-${new Date().toISOString().slice(0, 10)}.pdf`);
      setNotice({
        type: 'success',
        text: `${printed} ancien(s) badge(s) exporté(s)${skipped > 0 ? `, ${skipped} ignoré(s)` : ''}.`,
      });
      await markPrinted(source.map((row) => row.badge?.id).filter(Boolean) as string[]);
    } catch (error) {
      setNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Export PDF impossible.',
      });
    } finally {
      setBusy(false);
    }
  }, [academicYearName, busy, legacyRows, markPrinted, schoolName, selected]);

  const openPreview = useCallback(async (row: StaffBadgeRow) => {
    const token = row.badge?.token;
    if (!token) return;
    try {
      const dataUrl = await qrPreviewDataUrl(token);
      setPreview({
        dataUrl,
        entry: {
          token,
          firstName: row.firstName,
          lastName: row.lastName,
          matricule: row.matricule,
          className: row.roleLabel,
        },
      });
    } catch {
      setNotice({ type: 'error', text: 'Aperçu impossible.' });
    }
  }, []);

  const cardPreview = cardPreviewUserId ? cardByUser.get(cardPreviewUserId) || null : null;


  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          <div className="text-sm text-emerald-950">
            <p className="font-semibold">Badge personnel = carte d’identité</p>
            <p className="mt-1 text-emerald-900/80">
              Pour les membres du personnel qui ont une carte d’identité, le QR du badge
              (token opaque, <strong>aucune donnée personnelle</strong>) est imprimé au
              <strong> verso de la carte</strong>. Les profils sans carte conservent
              temporairement l’ancien badge.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Cartes d’identité', value: printableCards.length, tone: 'bg-emerald-100 text-emerald-700' },
          { label: 'Anciens badges', value: legacyRows.length, tone: 'bg-slate-100 text-slate-700' },
          { label: 'QR actifs', value: stats.withActiveBadge, tone: 'bg-blue-100 text-blue-700' },
          { label: 'Sans QR', value: stats.withoutBadge, tone: 'bg-amber-100 text-amber-700' },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className={`inline-flex rounded-xl px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${card.tone}`}>
              {card.label}
            </span>
            <p className="mt-2 text-2xl font-bold text-slate-900">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Nom, matricule, matière…"
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          >
            <option value="all">Tout le personnel</option>
            <option value="teacher">Enseignants</option>
            <option value="admin">Administration</option>
          </select>

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          >
            <option value="all">Tous les statuts</option>
            <option value="active">QR actif</option>
            <option value="revoked">QR révoqué</option>
            <option value="none">Sans QR</option>
          </select>

          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : notice.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-slate-200 bg-slate-50 text-slate-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}


      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={busy || selected.size === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
          Générer pour la sélection ({selected.size})
        </button>

        <button
          type="button"
          onClick={handlePrintSelectedCard}
          disabled={busy || selectedCards.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
        >
          <Printer className="h-4 w-4" />
          {selectedCards.length > 1 ? 'Imprimer les cartes sélectionnées' : 'Imprimer cette carte'}
        </button>

        <button
          type="button"
          onClick={handlePrintAllCards}
          disabled={busy || printableCards.length === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 disabled:opacity-40"
        >
          <Printer className="h-4 w-4" />
          Imprimer tout le personnel ({printableCards.length})
        </button>

        <button
          type="button"
          onClick={() => void exportFlatPdf(selectedCards.length > 0 ? selectedCards : printableCards)}
          disabled={busy || (selectedCards.length === 0 && printableCards.length === 0)}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
          title="PDF aplati 600 dpi (une image par face, QR inclus)"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
          PDF aplati {selectedCards.length > 0 ? `(${selectedCards.length})` : `(${printableCards.length})`}
        </button>

        {legacyRows.length > 0 && (
          <button
            type="button"
            onClick={() => void handleExportLegacyPdf()}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40"
          >
            <Printer className="h-4 w-4" />
            Ancien badge PDF (sans carte)
          </button>
        )}
      </div>


      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        {loading && (
          <div className="px-4 py-10 text-center">
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
          </div>
        )}

        {!loading && rows.length === 0 && (
          <div className="px-4 py-12 text-center text-sm text-slate-500">
            <GraduationCap className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            Aucun membre du personnel ne correspond aux filtres.
          </div>
        )}

        {!loading &&
          rows.map((row) => {
            const active = row.badge?.status === 'active';
            const card = cardByUser.get(row.userId) || null;
            return (
              <div
                key={row.userId}
                className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <input
                    type="checkbox"
                    checked={selected.has(row.userId)}
                    onChange={() => toggleRow(row.userId)}
                    aria-label={`Sélectionner ${row.firstName} ${row.lastName}`}
                    className="mt-1.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                    {card ? (
                      <IdCard size={16} />
                    ) : row.staffType === 'teacher' ? (
                      <GraduationCap size={16} />
                    ) : (
                      <Briefcase size={16} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">
                      {row.firstName} {row.lastName}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {card?.idNumber || row.matricule} · {row.roleLabel}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {card ? (
                        <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          Carte d’identité
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          Carte d’identité non disponible pour ce profil
                        </span>
                      )}
                      {active && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          QR actif
                        </span>
                      )}
                      {row.badge?.status === 'revoked' && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                          Révoqué
                        </span>
                      )}
                      {row.badge?.status === 'replaced' && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                          Remplacé
                        </span>
                      )}
                      {!row.badge && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          Aucun QR
                        </span>
                      )}
                      {row.badge?.tokenPrefix && (
                        <span className="font-mono text-[10px] text-slate-400">
                          {row.badge.tokenPrefix}…
                        </span>
                      )}
                      {row.badge?.printedCount ? (
                        <span className="text-[10px] text-slate-400">
                          imprimé {row.badge.printedCount}×
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>


                <div className="flex flex-wrap items-center gap-1.5 pl-7 sm:pl-0">
                  {card && active && (
                    <button
                      type="button"
                      onClick={() => printCardList([card])}
                      title="Imprimer la carte d’identité (recto + verso)"
                      className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-emerald-700"
                    >
                      <Printer className="h-4 w-4" />
                    </button>
                  )}
                  {active && (
                    <button
                      type="button"
                      onClick={() =>
                        card ? setCardPreviewUserId(row.userId) : void openPreview(row)
                      }
                      title={card ? 'Aperçu de la carte (recto + verso)' : 'Prévisualiser le QR'}
                      className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  )}
                  {active && (
                    <button
                      type="button"
                      onClick={() => void handleRevoke(row)}
                      disabled={busy}
                      title="Révoquer le QR"
                      className="rounded-lg p-2 text-rose-500 transition-colors hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Ban className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRenew(row)}
                    disabled={busy}
                    title={
                      card ? 'Régénérer le QR (au verso de la carte)' : 'Générer un nouveau badge'
                    }
                    className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-emerald-700"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
      </div>


      {/* Aperçu carte d'identité : recto + verso avec le QR réel. */}
      {cardPreview && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-6 w-full max-w-4xl rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-700">
                  Carte d’identité (recto + verso)
                </p>
                <h3 className="mt-1 text-lg font-bold text-slate-900">
                  {cardPreview.firstName} {cardPreview.lastName}
                </h3>
                <p className="text-xs text-slate-500">
                  {cardPreview.idNumber} · {cardPreview.profession || 'Profession non renseignée'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCardPreviewUserId(null)}
                aria-label="Fermer l’aperçu"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <div className="id-sheet-row">
                <IdCardFront person={cardPreview} />
                <IdCardBack
                  person={cardPreview}
                  qrImageUrl={qrByProfile[cardPreview.profileId] ?? null}
                  academicYearLabel={formatAcademicYearLabel(academicYearName)}
                />
              </div>
            </div>

            {!qrByProfile[cardPreview.profileId] && (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Aucun QR actif pour cette personne : le verso est imprimé sans QR. Utilisez
                « Générer » ou « Régénérer le QR ».
              </p>
            )}

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const row = rowByUser.get(cardPreview.userId);
                  if (row) void handleRenew(row);
                }}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40"
              >
                <RefreshCw className="h-4 w-4" />
                Régénérer le QR
              </button>
              <button
                type="button"
                onClick={() => printCardList([cardPreview])}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <Printer className="h-4 w-4" />
                Imprimer cette carte
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ancien badge (profils sans carte d'identité uniquement). */}
      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
                  Ancien badge (profil sans carte)
                </p>
                <h3 className="mt-1 text-lg font-bold text-slate-900">
                  {preview.entry.firstName} {preview.entry.lastName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                aria-label="Fermer l’aperçu"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex flex-col items-center rounded-2xl border border-slate-200 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview.dataUrl} alt="QR code du badge" className="h-52 w-52" />
              <p className="mt-3 font-mono text-xs text-slate-500">{preview.entry.matricule}</p>
              <p className="text-xs text-slate-500">{preview.entry.className}</p>
            </div>
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Carte d’identité non disponible pour ce profil : l’ancien badge est conservé.
            </p>
          </div>
        </div>
      )}

      {printPortal}
    </div>
  );
}

