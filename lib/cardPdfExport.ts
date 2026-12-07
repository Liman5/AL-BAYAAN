// ============================================================
// AL-BAYAAN — Export PDF « aplati » des cartes d'identité
//
// Objectif : un PDF que l'imprimeur accepte, c'est-à-dire UNE IMAGE
// PAR FACE (recto / verso) : aucun texte éditable, aucune annotation,
// aucun champ de formulaire, aucun calque.
//
//   * rendu 600 dpi à partir des données passées (donc des données
//     actuelles de la base, rechargées juste avant l'export) ;
//   * textes, photo, cadre vert et QR dessinés DANS l'image ;
//   * A4, 4 personnes par page, une ligne = recto + verso ;
//   * contrôle automatique du PDF produit + régénération si besoin.
// ============================================================

import { jsPDF } from 'jspdf';
import { CARD_SIZE_MM, renderCardFace } from '@/lib/cardRaster';
import type { StaffCardPerson } from '@/lib/staffCards';

export interface FlatCardEntry {
  person: StaffCardPerson;
  /** QR du badge (data URL) — facultatif, dessiné au verso. */
  qrDataUrl?: string | null;
}

export interface PdfInspection {
  pages: number;
  /** Nombre d'images réellement DESSINÉES (opérateurs `Do`). */
  images: number;
  expectedImages: number;
  /** Objets image stockés (jsPDF mutualise les visuels identiques). */
  imageObjects: number;
  hasTextOperators: boolean;
  hasFormFields: boolean;
  hasAnnotations: boolean;
  /** Polices déclarées dans le PDF (informations seulement : aucun texte). */
  declaredFonts: number;
  imageSizes: string[];
  ok: boolean;
  details: string;
}

const PAGE_MM = { width: 210, height: 297 };
const MARGIN_MM = { top: 10, left: 11, gap: 5, columnGap: 4 };

/**
 * Contrôle structurel du PDF produit.
 *
 * On n'analyse que les flux de contenu « texte » (les flux d'images sont
 * binaires et peuvent contenir n'importe quelle suite d'octets, d'où les
 * faux positifs d'un simple balayage du fichier entier).
 *
 * Le PDF est valide si :
 *   - chaque face est dessinée par une image (`Do`) — une image par carte ;
 *   - aucun opérateur de texte n'est présent (`BT` / `Tj` / `TJ`) ;
 *   - aucun champ de formulaire, aucune annotation.
 */
export function inspectFlatPdf(bytes: Uint8Array, expectedImages: number): PdfInspection {
  let text = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    text += String.fromCharCode.apply(
      null,
      Array.from(bytes.subarray(i, i + chunk)) as unknown as number[],
    );
  }

  const count = (pattern: RegExp) => (text.match(pattern) || []).length;

  const pages = count(/\/Type\s*\/Page[^s]/g);
  const imageObjects = count(/\/Subtype\s*\/Image/g);
  const hasFormFields = /\/AcroForm|\/Widget/.test(text);
  const hasAnnotations = /\/Annots/.test(text);

  const imageSizes: string[] = [];
  const sizePattern = /\/Subtype\s*\/Image[\s\S]{0,200}?\/Width\s+(\d+)[\s\S]{0,200}?\/Height\s+(\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = sizePattern.exec(text)) !== null) {
    imageSizes.push(`${match[1]}×${match[2]}`);
  }

  // Flux de contenu : on ignore les gros flux (images binaires).
  const streamPattern = /stream\r?\n([\s\S]*?)endstream/g;
  let draws = 0;
  let hasTextOperators = false;

  while ((match = streamPattern.exec(text)) !== null) {
    const body = match[1];
    if (body.length > 200000) continue; // image : on saute

    draws += (body.match(/(^|[\s\r\n])\/[A-Za-z0-9._-]+\s+Do(\s|$)/g) || []).length;
    if (/(^|[\s\r\n])BT(\s|$)/.test(body) || /(^|[\s\r\n])T[jJ](\s|$)/.test(body)) {
      hasTextOperators = true;
    }
  }

  const declaredFonts = count(/\/Type\s*\/Font/g);

  const ok =
    draws === expectedImages &&
    !hasTextOperators &&
    !hasFormFields &&
    !hasAnnotations;

  const details = [
    `pages=${pages}`,
    `images dessinées=${draws}/${expectedImages}`,
    `objets image=${imageObjects}`,
    `texte=${hasTextOperators ? 'PRÉSENT' : 'aucun'}`,
    `formulaires=${hasFormFields ? 'PRÉSENTS' : 'aucun'}`,
    `annotations=${hasAnnotations ? 'PRÉSENTES' : 'aucune'}`,
    `polices déclarées=${declaredFonts} (aucun texte dessiné)`,
  ].join(', ');

  return {
    pages,
    images: draws,
    expectedImages,
    imageObjects,
    hasTextOperators,
    hasFormFields,
    hasAnnotations,
    declaredFonts,
    imageSizes,
    ok,
    details,
  };
}

export interface BuildFlatPdfOptions {
  /** Résolution des images intégrées (600 dpi par défaut). */
  dpi?: number;
  /** Inclure le verso après chaque recto. */
  withBacks?: boolean;
  /** Format d'image intégré. */
  format?: 'jpeg' | 'png';
  /** Qualité JPEG (0-1). */
  quality?: number;
  /** « Academic Year: 2026–2027 » dessiné au verso. */
  academicYearLabel?: string | null;
  onProgress?: (done: number, total: number) => void;
}

export interface BuildFlatPdfResult {
  bytes: Uint8Array;
  blob: Blob;
  inspection: PdfInspection;
  faces: number;
  regenerated: boolean;
}

function canvasToDataUrl(canvas: HTMLCanvasElement, format: 'jpeg' | 'png', quality: number) {
  return format === 'jpeg'
    ? canvas.toDataURL('image/jpeg', quality)
    : canvas.toDataURL('image/png');
}

function decodeBase64Pdf(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Construit le PDF aplati. `entries` doit refléter les données actuelles
 * (rechargées depuis l'API juste avant l'appel).
 */
export async function buildFlatCardsPdf(
  entries: FlatCardEntry[],
  options: BuildFlatPdfOptions = {},
): Promise<BuildFlatPdfResult> {
  const dpi = options.dpi ?? 600;
  const withBacks = options.withBacks ?? true;
  const format = options.format ?? 'jpeg';
  const quality = options.quality ?? 0.95;

  if (entries.length === 0) throw new Error('Aucune carte à exporter.');

  const rowsPerPage = 4;
  const totalFaces = entries.length * (withBacks ? 2 : 1);
  const canvas = document.createElement('canvas');

  const drawAll = async (doc: jsPDF, imageFormat: 'jpeg' | 'png') => {
    let done = 0;
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const row = index % rowsPerPage;

      if (row === 0 && index > 0) doc.addPage('a4', 'portrait');

      const y = MARGIN_MM.top + row * (CARD_SIZE_MM.height + MARGIN_MM.gap);
      const xFront = MARGIN_MM.left;
      const xBack = MARGIN_MM.left + CARD_SIZE_MM.width + MARGIN_MM.columnGap;

      await renderCardFace({ canvas, person: entry.person, face: 'front', dpi });
      doc.addImage(
        canvasToDataUrl(canvas, imageFormat, quality),
        imageFormat === 'jpeg' ? 'JPEG' : 'PNG',
        xFront,
        y,
        CARD_SIZE_MM.width,
        CARD_SIZE_MM.height,
      );
      done += 1;
      options.onProgress?.(done, totalFaces);

      if (withBacks) {
        await renderCardFace({
          canvas,
          person: entry.person,
          face: 'back',
          dpi,
          qrDataUrl: entry.qrDataUrl ?? null,
          academicYearLabel: options.academicYearLabel ?? null,
        });
        doc.addImage(
          canvasToDataUrl(canvas, imageFormat, quality),
          imageFormat === 'jpeg' ? 'JPEG' : 'PNG',
          xBack,
          y,
          CARD_SIZE_MM.width,
          CARD_SIZE_MM.height,
        );
        done += 1;
        options.onProgress?.(done, totalFaces);
      }
    }
  };

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: false });
  await drawAll(doc, format);

  let bytes = decodeBase64Pdf(doc.output('datauristring').split(',')[1] || '');
  let inspection = inspectFlatPdf(bytes, totalFaces);
  let regenerated = false;

  // Contrôle automatique : si le PDF contient autre chose que des images,
  // on le régénère intégralement en PNG (sans perte) puis on recontrôle.
  if (!inspection.ok) {
    regenerated = true;
    canvas.width = 0;
    canvas.height = 0;
    const retry = new jsPDF({ unit: 'mm', format: 'a4', compress: false });
    await drawAll(retry, 'png');
    bytes = decodeBase64Pdf(retry.output('datauristring').split(',')[1] || '');
    inspection = inspectFlatPdf(bytes, totalFaces);
  }

  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  return { bytes, blob, inspection, faces: totalFaces, regenerated };
}

/** Déclenche le téléchargement d'un blob dans le navigateur. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Nom de fichier daté pour l'export. */
export function flatPdfFilename(prefix = 'cartes-identite') {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${prefix}-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}.pdf`;
}
