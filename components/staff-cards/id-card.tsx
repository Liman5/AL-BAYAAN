'use client';

import { useEffect, useState } from 'react';
import {
  CARD_BACK_TEMPLATE,
  DEFAULT_PHOTO_BOX,
  cardTemplateFor,
  formatCardDate,
  genderCardLabel,
  toLegacyCardPerson,
  type LegacyCardPerson,
  type StaffCardPerson,
} from '@/lib/staffCards';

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
  const box = person.photoBox ?? DEFAULT_PHOTO_BOX;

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

      {person.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="id-photo"
          src={person.photoUrl}
          alt={`Photo de ${person.firstName} ${person.lastName}`.trim()}
          style={{
            left: u(box[0]),
            top: u(box[1]),
            width: u(box[2]),
            height: u(box[3]),
          }}
        />
      ) : null}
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

export function IdCardBack({ person }: { person: StaffCardPerson }) {
  return (
    <div
      className="id-card id-card--back"
      style={{ backgroundImage: `url('${CARD_BACK_TEMPLATE}')` }}
    >
      <IdCardQrSlot person={person} />
    </div>
  );
}

/** Une ligne d'impression : recto + verso côte à côte. */
export function IdCardRow({ person }: { person: StaffCardPerson }) {
  return (
    <div className="id-sheet-row">
      <IdCardFront person={person} />
      <IdCardBack person={person} />
    </div>
  );
}

/** Feuille A4 : 4 personnes maximum (une ligne = recto + verso). */
export function IdCardSheet({ people }: { people: StaffCardPerson[] }) {
  return (
    <div className="id-sheet">
      {people.map((person) => (
        <IdCardRow key={person.profileId || person.userId || person.idNumber || person.lastName} person={person} />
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
