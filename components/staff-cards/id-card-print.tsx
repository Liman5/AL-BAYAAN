'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { chunkStaffForPrint, IdCardSheet } from '@/components/staff-cards/id-card';
import {
  CARD_BACK_TEMPLATE,
  CARD_PHOTO_FRAME_TEMPLATE,
  cardTemplateFor,
  type StaffCardPerson,
} from '@/lib/staffCards';

// ============================================================
// AL-BAYAAN — Impression des cartes d'identité
//
// Même principe que cards.html : la liste à imprimer est rendue
// dans un portail attaché à <body>, le reste de l'application est
// masqué en CSS (body[data-print-staff-cards='1']), puis
// window.print() est appelé une fois les images et polices prêtes.
// ============================================================

function preloadImages(urls: string[]): Promise<void> {
  const unique = Array.from(new Set(urls.filter(Boolean)));
  return Promise.all(
    unique.map(
      (url) =>
        new Promise<void>((resolve) => {
          const image = new Image();
          image.onload = () => resolve();
          image.onerror = () => resolve();
          image.src = url;
        }),
    ),
  ).then(() => undefined);
}

export function IdCardPrintPortal({
  people,
  qrByProfile,
  academicYearLabel,
}: {
  people: StaffCardPerson[];
  qrByProfile?: Record<string, string>;
  academicYearLabel?: string | null;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    document.body.dataset.printStaffCards = '1';
    return () => {
      delete document.body.dataset.printStaffCards;
    };
  }, []);

  if (!mounted) return null;

  return createPortal(
    <div className="id-cards-print-portal">
      {chunkStaffForPrint(people).map((page, index) => (
        <IdCardSheet
          key={index}
          people={page}
          qrByProfile={qrByProfile}
          academicYearLabel={academicYearLabel}
        />
      ))}
    </div>,
    document.body,
  );
}

/**
 * Hook d'impression : `printCards([personne])` pour une carte,
 * `printCards(toutesLesPersonnes)` pour tout le personnel
 * (4 personnes par page A4, recto + verso sur chaque ligne).
 */
export function useIdCardPrint(
  qrByProfile?: Record<string, string>,
  academicYearLabel?: string | null,
) {
  const [printList, setPrintList] = useState<StaffCardPerson[] | null>(null);

  const printCards = useCallback((people: StaffCardPerson[]) => {
    if (!people || people.length === 0) return;
    setPrintList(people);
  }, []);

  useEffect(() => {
    if (!printList) return;
    let cancelled = false;

    const run = async () => {
      const images = [
        CARD_BACK_TEMPLATE,
        CARD_PHOTO_FRAME_TEMPLATE,
        cardTemplateFor('teacher'),
        cardTemplateFor('headmaster'),
        ...printList.map((person) => person.photoUrl || '').filter(Boolean),
      ];

      await preloadImages(images).catch(() => undefined);
      try {
        await (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready;
      } catch {
        // Les polices locales sont déjà chargées : rien à faire.
      }
      // Laisse au navigateur le temps de peindre les fonds.
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (cancelled) return;

      window.print();
      setPrintList(null);
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [printList]);

  return {
    printing: Boolean(printList),
    printCards,
    printPortal: printList ? (
      <IdCardPrintPortal
        people={printList}
        qrByProfile={qrByProfile}
        academicYearLabel={academicYearLabel}
      />
    ) : null,
  };
}
