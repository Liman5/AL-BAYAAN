'use client';

import { useEffect, useState } from 'react';
import {
  CARD_BACK_TEMPLATE,
  CARD_PHOTO_FRAME_TEMPLATE,
  cardTemplateFor,
  formatCardDate,
  genderCardLabel,
  splitPhoneNumbers,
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
    'firstName' | 'lastName' | 'dateOfBirth' | 'gender' | 'profession' | 'address'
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
];

/**
 * Téléphone : 1ʳᵉ ligne à 117,3 pt = pile sur le libellé « MOBILE » du
 * fond (mesuré : glyphes 590→609 px pour un libellé à 590→608 px).
 *
 * Deux numéros : les deux lignes passent en 4,6 pt (classe
 * `id-field--phone-double`) pour tenir dans l'espace entre « MOBILE »
 * et « ID N° » ; le second numéro s'imprime sous le premier.
 *
 * Le numéro d'ID ne bouge JAMAIS (128,5 pt) : il reste aligné avec son
 * libellé « ID N° » du fond, quel que soit le nombre de téléphones.
 */
const PHONE_FIRST_TOP = 117.3;
const PHONE_SECOND_TOP = 122;
const PHONE_LEFT = 84;
const ID_TOP = 128.5;

function fieldValue(person: StaffCardPerson, key: (typeof CARD_FIELDS)[number]['key']) {
  if (key === 'dateOfBirth') return formatCardDate(person.dateOfBirth);
  if (key === 'gender') return genderCardLabel(person.gender);
  return person[key] ?? '';
}

export function IdCardFront({ person }: { person: StaffCardPerson }) {
  // Un seul numéro → une ligne ; deux numéros → le second SOUS le premier.
  const phones = splitPhoneNumbers(person.phone);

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

      {phones.map((phone, index) => (
        <div
          key={`phone-${index}`}
          className={`id-field id-field--phone${phones.length > 1 ? ' id-field--phone-double' : ''}`}
          style={{
            left: u(PHONE_LEFT),
            top: u(index === 0 ? PHONE_FIRST_TOP : PHONE_SECOND_TOP),
          }}
        >
          {phone}
        </div>
      ))}

      <div
        className="id-field id-field--number"
        style={{ left: u(48.1), top: u(ID_TOP) }}
      >
        {person.idNumber ?? ''}
      </div>

      {/* a) fond de carte (ci-dessus) → b) photo dans une fenêtre SANS
          arrondi → c) cadre PNG transparent posé par-dessus, qui masque
          les bords de la photo et dessine les coins arrondis. */}
      <div className="card-photo">
        {person.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={person.photoUrl}
            alt={`Photo de ${person.firstName} ${person.lastName}`.trim()}
          />
        ) : null}
      </div>

      <div className="card-photo-frame" aria-hidden="true">{/* cadre vert */}</div>
    </div>
  );
}

/**
 * Emplacement QR du verso : left 138 pt / top 55 pt / 60 × 60 pt,
 * soit 56,8 % / 35,9 % / 24,7 % / 39,2 % de la carte, sur fond blanc.
 *
 * Ordre de priorité :
 *   1. `qrImageUrl` (QR réel du badge du personnel, fourni par la page
 *      « Badge personnel ») ;
 *   2. `window.generateQR(person)` si la plateforme l'a branché ;
 *   3. sinon : emplacement vide (aucun contour, aucun texte).
 */
function IdCardQrSlot({
  person,
  qrImageUrl,
}: {
  person: StaffCardPerson;
  qrImageUrl?: string | null;
}) {
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    if (qrImageUrl) {
      setHtml(null);
      return;
    }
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
  }, [person, qrImageUrl]);

  const style = { left: '56.8%', top: '35.9%', width: '24.7%', height: '39.2%' };

  if (qrImageUrl) {
    return (
      <div className="id-qr-slot" style={style}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qrImageUrl} alt={`QR code ${person.idNumber ?? ''}`.trim()} />
      </div>
    );
  }

  if (html) {
    return <div className="id-qr-slot" style={style} dangerouslySetInnerHTML={{ __html: html }} />;
  }

  return <div className="id-qr-slot" style={style} aria-hidden="true" />;
}

export function IdCardBack({
  person,
  qrImageUrl,
  academicYearLabel,
}: {
  person: StaffCardPerson;
  qrImageUrl?: string | null;
  /** « Academic Year: 2026–2027 » — année scolaire active de la plateforme. */
  academicYearLabel?: string | null;
}) {
  return (
    <div
      className="id-card id-card--back"
      style={{ backgroundImage: `url('${CARD_BACK_TEMPLATE}')` }}
    >
      {/* Aucun texte ajouté : « Academic Year » est dans l'image du verso
          et il n'y a pas de date d'expiration. */}
      {/* « Academic Year » n'est plus dans l'image : il est dessiné ici à
          partir de l'année scolaire active (Administration → Années scolaires). */}
      {academicYearLabel ? <div className="id-verso-year">{academicYearLabel}</div> : null}
      <IdCardQrSlot person={person} qrImageUrl={qrImageUrl} />
    </div>
  );
}

/** Une ligne d'impression : recto + verso côte à côte. */
export function IdCardRow({
  person,
  qrImageUrl,
  academicYearLabel,
}: {
  person: StaffCardPerson;
  qrImageUrl?: string | null;
  academicYearLabel?: string | null;
}) {
  return (
    <div className="id-sheet-row">
      <IdCardFront person={person} />
      <IdCardBack person={person} qrImageUrl={qrImageUrl} academicYearLabel={academicYearLabel} />
    </div>
  );
}

/** Feuille A4 : 4 personnes maximum (une ligne = recto + verso). */
export function IdCardSheet({
  people,
  qrByProfile,
  academicYearLabel,
}: {
  people: StaffCardPerson[];
  qrByProfile?: Record<string, string>;
  academicYearLabel?: string | null;
}) {
  return (
    <div className="id-sheet">
      {people.map((person) => (
        <IdCardRow
          key={person.profileId || person.userId || person.idNumber || person.lastName}
          person={person}
          qrImageUrl={qrByProfile?.[person.profileId] ?? null}
          academicYearLabel={academicYearLabel}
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
