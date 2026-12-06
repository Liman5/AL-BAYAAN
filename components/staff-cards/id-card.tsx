'use client';

import { useEffect, useState } from 'react';
import {
  CARD_BACK_TEMPLATE,
  cardTemplateFor,
  formatCardDate,
  genderCardLabel,
  toLegacyCardPerson,
  type LegacyCardPerson,
  type StaffCardPerson,
} from '@/lib/staffCards';
import {
  EMPTY_STAFF_CARD_SETTINGS,
  formatExpiryLabel,
  type StaffCardSettings,
} from '@/lib/staffCardSettings';

// ============================================================
// AL-BAYAAN — Rendu de la carte d'identité (recto / verso)
//
// Reprise pixel pour pixel de cartes-al-bayaan/cards.html :
//   * 1 unité de design = 1 pt du document Canva d'origine ;
//   * carte CR80 85,6 × 54 mm ;
//   * fond = template PNG + données lues en base (aucune donnée
//     n'est figée dans l'image).
// ============================================================

declare global {
  interface Window {
    /**
     * Générateur de QR de la plateforme (branchement ultérieur).
     * Doit retourner du HTML (svg ou <img>) pour la personne reçue.
     * Tant qu'il n'est pas défini, l'emplacement du verso affiche
     * le libellé « QR » (comme dans cards.html).
     */
    generateQR?: (person: LegacyCardPerson) => string;
  }
}

const u = (value: number) => `calc(${value} * var(--u))`;

/** Positions des champs — identiques à FIELDS dans cards.html. */
const CARD_FIELDS: Array<{
  key: keyof Pick<
    StaffCardPerson,
    'firstName' | 'lastName' | 'dateOfBirth' | 'gender' | 'profession' | 'address' | 'phone'
  >;
  top: number;
  left: number;
  name?: boolean;
}> = [
  { key: 'firstName', top: 55, left: 84.5, name: true },
  { key: 'lastName', top: 65, left: 84.5, name: true },
  { key: 'dateOfBirth', top: 74.9, left: 84.5 },
  { key: 'gender', top: 84.2, left: 84 },
  { key: 'profession', top: 95.8, left: 84 },
  { key: 'address', top: 105.3, left: 84 },
  { key: 'phone', top: 117.3, left: 84 },
];

function fieldValue(person: StaffCardPerson, key: (typeof CARD_FIELDS)[number]['key']) {
  if (key === 'dateOfBirth') return formatCardDate(person.dateOfBirth);
  if (key === 'gender') return genderCardLabel(person.gender);
  return person[key] ?? '';
}

export function IdCardFront({ person }: { person: StaffCardPerson }) {
  return (
    <div
      className="id-card id-card--front"
      style={{ backgroundImage: `url('${cardTemplateFor(person.role)}')` }}
    >
      {CARD_FIELDS.map((field) => (
        <div
          key={field.key}
          className={`id-field${field.name ? ' id-field--name' : ''}`}
          style={{ left: u(field.left), top: u(field.top) }}
        >
          {fieldValue(person, field.key)}
        </div>
      ))}

      <div className="id-field id-field--number" style={{ left: u(48.1), top: u(128) }}>
        {person.idNumber ?? ''}
      </div>

      {/* Fenêtre photo fixe (pourcentages de la carte) : elle épouse le
          cadre vert du fond, quel que soit le modèle. */}
      <div className="card-photo">
        {person.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={person.photoUrl}
            alt={`Photo de ${person.firstName} ${person.lastName}`.trim()}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Emplacement QR du verso (x 130,7 / y 53,4 / 44,2 × 44,1 pt).
 * Le contenu vient de `window.generateQR(person)` dès qu'il est branché.
 */
function IdCardQrSlot({ person }: { person: StaffCardPerson }) {
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    const generator = typeof window === 'undefined' ? undefined : window.generateQR;
    if (typeof generator !== 'function') {
      setHtml(null);
      return;
    }
    try {
      const output = generator(toLegacyCardPerson(person));
      setHtml(output ? String(output) : null);
    } catch {
      setHtml(null);
    }
  }, [person]);

  const style = { left: u(130.7), top: u(53.4), width: u(44.2), height: u(44.1) };

  if (html) {
    return <div className="id-qr-slot" style={style} dangerouslySetInnerHTML={{ __html: html }} />;
  }

  return (
    <div className="id-qr-slot" style={style} aria-hidden="true">
      QR
    </div>
  );
}

export function IdCardBack({
  person,
  settings = EMPTY_STAFF_CARD_SETTINGS,
}: {
  person: StaffCardPerson;
  settings?: StaffCardSettings;
}) {
  const expiryLabel = formatExpiryLabel(settings.expiresOn);

  return (
    <div
      className="id-card id-card--back"
      style={{ backgroundImage: `url('${CARD_BACK_TEMPLATE}')` }}
    >
      {/* Textes du verso : rendus depuis les réglages de la plateforme. */}
      {settings.academicYearLabel ? (
        <div className="id-verso-line id-verso-line--year">
          Academic Year: {settings.academicYearLabel}
        </div>
      ) : null}

      {expiryLabel ? (
        <div className="id-verso-line id-verso-line--expiry">Expires on: {expiryLabel}</div>
      ) : null}

      <IdCardQrSlot person={person} />
    </div>
  );
}

/** Une ligne d'impression : recto + verso côte à côte. */
export function IdCardRow({
  person,
  settings,
}: {
  person: StaffCardPerson;
  settings?: StaffCardSettings;
}) {
  return (
    <div className="id-sheet-row">
      <IdCardFront person={person} />
      <IdCardBack person={person} settings={settings} />
    </div>
  );
}

/** Feuille A4 : 4 personnes maximum (une ligne = recto + verso). */
export function IdCardSheet({
  people,
  settings,
}: {
  people: StaffCardPerson[];
  settings?: StaffCardSettings;
}) {
  return (
    <div className="id-sheet">
      {people.map((person) => (
        <IdCardRow
          key={person.profileId || person.userId || person.idNumber || person.lastName}
          person={person}
          settings={settings}
        />
      ))}
    </div>
  );
}

/** Découpe la liste en pages de 4 personnes (comme cards.html). */
export function chunkStaffForPrint(people: StaffCardPerson[], perPage = 4): StaffCardPerson[][] {
  const pages: StaffCardPerson[][] = [];
  for (let index = 0; index < people.length; index += perPage) {
    pages.push(people.slice(index, index + perPage));
  }
  return pages;
}
