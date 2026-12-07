// ============================================================
// AL-BAYAAN — Rendu « aplati » des faces de la carte d'identité
//
// Chaque face est dessinée dans un <canvas> à la résolution demandée
// (600 dpi par défaut) : fond + textes + photo + cadre vert + QR sont
// TOUS dans l'image finale. Aucun texte n'est ajouté après coup, donc
// le PDF produit ne contient que des images (ni texte éditable, ni
// calque, ni annotation).
//
// Les positions sont celles du design d'origine (242,88 × 153 pt),
// identiques aux composants React `IdCardFront` / `IdCardBack`.
// ============================================================

import {
  CARD_BACK_TEMPLATE,
  CARD_FIELD_MAX_WIDTH,
  CARD_ID_MAX_WIDTH,
  CARD_PHOTO_FRAME_TEMPLATE,
  CARD_PHOTO_WINDOW,
  CARD_VERSO_YEAR,
  cardTemplateFor,
  formatCardDate,
  genderCardLabel,
  splitPhoneNumbers,
  type StaffCardPerson,
} from '@/lib/staffCards';

/** Dimensions du design d'origine, en points. */
export const CARD_DESIGN_PT = { width: 242.88, height: 153 } as const;

/** Dimensions physiques de la carte (CR80). */
export const CARD_SIZE_MM = { width: 85.6, height: 54 } as const;

/** Emplacement du QR au verso (voir IdCardQrSlot). */
export const CARD_QR_SLOT = {
  left: 56.8,
  top: 35.9,
  width: 24.7,
  height: 39.2,
} as const;

const FIELDS: Array<{
  key: 'firstName' | 'lastName' | 'dateOfBirth' | 'gender' | 'profession' | 'address';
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

const PHONE_FIRST_TOP = 117.3;
const PHONE_SECOND_TOP = 122;
const PHONE_LEFT = 84;
const ID_TOP = 128.5;

const FONT_FIELD = "'Poppins', system-ui, sans-serif";
const FONT_NAME = "'Alfa Slab One', Georgia, serif";
const FONT_ID = "'League Spartan', Arial, sans-serif";

const imageCache = new Map<string, Promise<HTMLImageElement>>();

/** Charge (et met en cache) une image, en attendant sa décompression. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached) return cached;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Image introuvable : ${src}`));
    img.src = src;
  });

  imageCache.set(src, promise);
  return promise;
}

/** Force le chargement des polices utilisées par la carte. */
export async function ensureCardFonts(dpi = 600): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const px = Math.round(20 * (dpi / 72));
  await Promise.all([
    document.fonts.load(`500 ${px}px 'Poppins'`),
    document.fonts.load(`400 ${px}px 'Alfa Slab One'`),
    document.fonts.load(`700 ${px}px 'League Spartan'`),
  ]);
  await document.fonts.ready;
}

/**
 * Dessine un texte avec la même mise en page que la CSS (`line-height: 1`) :
 * la ligne est centrée verticalement dans une boîte de hauteur = corps.
 */
function drawFieldText(
  ctx: CanvasRenderingContext2D,
  text: string,
  options: {
    family: string;
    weight: number;
    sizePt: number;
    topPt: number;
    leftPt: number;
    maxWidthPt?: number;
  },
  scale: number,
) {
  if (!text) return;

  let value = text;
  let sizePx = options.sizePt * scale;
  const maxWidth = options.maxWidthPt ? options.maxWidthPt * scale : null;

  const applyFont = (px: number) => {
    ctx.font = `${options.weight} ${px}px ${options.family}`;
  };

  applyFont(sizePx);

  // Anti-débordement : on ne laisse jamais le texte passer sous la photo.
  if (maxWidth) {
    const current = ctx.measureText(value).width;
    if (current > maxWidth) {
      // 1) réduire la police (jusqu'à 70 % du corps d'origine)
      sizePx = Math.max(sizePx * 0.7, sizePx * (maxWidth / current));
      applyFont(sizePx);

      // 2) si ce n'est pas suffisant, tronquer proprement avec « … »
      if (ctx.measureText(value).width > maxWidth) {
        let cut = value;
        while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
          cut = cut.slice(0, -1);
        }
        value = `${cut.trimEnd()}…`;
      }
    }
  }

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#000000';

  const metrics = ctx.measureText(value);
  const ascent = metrics.fontBoundingBoxAscent ?? sizePx * 1.05;
  const descent = metrics.fontBoundingBoxDescent ?? sizePx * 0.35;
  const lineHeight = sizePx; // équivalent de `line-height: 1`
  const baseline = options.topPt * scale + (lineHeight - (ascent + descent)) / 2 + ascent;

  ctx.fillText(value, options.leftPt * scale, baseline);
}

/** Dessine une image en « cover » (comme object-fit: cover / object-position: center top). */
function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const ratio = Math.max(dw / img.naturalWidth, dh / img.naturalHeight);
  const sw = dw / ratio;
  const sh = dh / ratio;
  const sx = (img.naturalWidth - sw) / 2;
  const sy = 0;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function fieldValue(person: StaffCardPerson, key: (typeof FIELDS)[number]['key']): string {
  if (key === 'dateOfBirth') return formatCardDate(person.dateOfBirth);
  if (key === 'gender') return genderCardLabel(person.gender);
  return (person[key] as string | null) ?? '';
}

export interface RenderFaceOptions {
  canvas: HTMLCanvasElement;
  person: StaffCardPerson;
  face: 'front' | 'back';
  dpi?: number;
  /** QR du badge (data URL) dessiné au verso ; null = pas de QR. */
  qrDataUrl?: string | null;
  /** « Academic Year: 2026–2027 » (année scolaire active). */
  academicYearLabel?: string | null;
}

/**
 * Dessine une face complète de la carte dans le canvas fourni.
 * Le canvas est redimensionné à la taille exacte de la carte au DPI choisi.
 */
export async function renderCardFace({
  canvas,
  person,
  face,
  dpi = 600,
  qrDataUrl = null,
  academicYearLabel = null,
}: RenderFaceOptions): Promise<HTMLCanvasElement> {
  await ensureCardFonts(dpi);

  const scale = dpi / 72;
  const width = Math.round(CARD_DESIGN_PT.width * scale);
  const height = Math.round(CARD_DESIGN_PT.height * scale);

  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponible.');
  ctx.clearRect(0, 0, width, height);

  if (face === 'back') {
    const back = await loadImage(CARD_BACK_TEMPLATE);
    ctx.drawImage(back, 0, 0, width, height);

    // « Academic Year: … » — dessiné (l'image du verso ne le contient plus).
    if (academicYearLabel) {
      const yearPx = CARD_VERSO_YEAR.sizePt * scale;
      ctx.font = `700 ${yearPx}px ${FONT_FIELD}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#000000';

      const metrics = ctx.measureText('Hg');
      const ascent = metrics.fontBoundingBoxAscent ?? yearPx * 1.05;
      const descent = metrics.fontBoundingBoxDescent ?? yearPx * 0.35;
      const baseline = CARD_VERSO_YEAR.topPt * scale + (yearPx - (ascent + descent)) / 2 + ascent;

      ctx.fillText(academicYearLabel, (CARD_VERSO_YEAR.centerXPercent / 100) * width, baseline);
      ctx.textAlign = 'start';
    }

    if (qrDataUrl) {
      const slotX = (CARD_QR_SLOT.left / 100) * width;
      const slotY = (CARD_QR_SLOT.top / 100) * height;
      const slotW = (CARD_QR_SLOT.width / 100) * width;
      const slotH = (CARD_QR_SLOT.height / 100) * height;

      // Case blanche (zone de silence) + QR à 92 %.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(slotX, slotY, slotW, slotH);

      const qr = await loadImage(qrDataUrl);
      const size = Math.min(slotW, slotH) * 0.92;
      ctx.drawImage(qr, slotX + (slotW - size) / 2, slotY + (slotH - size) / 2, size, size);
    }

    return canvas;
  }

  // ——— RECTO ———
  const template = await loadImage(cardTemplateFor(person.role));
  ctx.drawImage(template, 0, 0, width, height);

  for (const field of FIELDS) {
    drawFieldText(
      ctx,
      fieldValue(person, field.key),
      {
        family: field.name ? FONT_NAME : FONT_FIELD,
        weight: field.name ? 400 : 500,
        sizePt: field.name ? 4.8 : 5.3,
        topPt: field.top,
        leftPt: field.left,
        maxWidthPt: (CARD_FIELD_MAX_WIDTH / 100) * CARD_DESIGN_PT.width,
      },
      scale,
    );
  }

  const phones = splitPhoneNumbers(person.phone);
  phones.forEach((phone, index) => {
    drawFieldText(
      ctx,
      phone,
      {
        family: FONT_FIELD,
        weight: 500,
        sizePt: phones.length > 1 ? 4.6 : 5.3,
        topPt: index === 0 ? PHONE_FIRST_TOP : PHONE_SECOND_TOP,
        leftPt: PHONE_LEFT,
        maxWidthPt: (CARD_FIELD_MAX_WIDTH / 100) * CARD_DESIGN_PT.width,
      },
      scale,
    );
  });

  drawFieldText(
    ctx,
    person.idNumber ?? '',
    {
      family: FONT_ID,
      weight: 700,
      sizePt: 8,
      topPt: ID_TOP,
      leftPt: 48.1,
      maxWidthPt: (CARD_ID_MAX_WIDTH / 100) * CARD_DESIGN_PT.width,
    },
    scale,
  );

  // Photo dans sa fenêtre (sans arrondi), puis cadre vert par-dessus.
  if (person.photoUrl) {
    try {
      const photo = await loadImage(person.photoUrl);
      const px = (CARD_PHOTO_WINDOW.left / 100) * width;
      const py = (CARD_PHOTO_WINDOW.top / 100) * height;
      const pw = (CARD_PHOTO_WINDOW.width / 100) * width;
      const ph = (CARD_PHOTO_WINDOW.height / 100) * height;

      ctx.save();
      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
      ctx.clip();
      drawCover(ctx, photo, px, py, pw, ph);
      ctx.restore();
    } catch {
      // Photo indisponible : la carte reste valide (cadre seul).
    }
  }

  const frame = await loadImage(CARD_PHOTO_FRAME_TEMPLATE);
  ctx.drawImage(frame, 0, 0, width, height);

  return canvas;
}
