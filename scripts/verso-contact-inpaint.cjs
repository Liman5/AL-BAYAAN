/**
 * ============================================================
 * AL-BAYAAN — Verso de la carte : préparation du fond
 *
 * Le verso d'origine contenait :
 *   * « Academic Year: 2026–2027 » (désormais affiché par le code,
 *     à partir de l'année scolaire active de la plateforme) ;
 *   * « +228 71 78 36 23 / 92 91 57 86 » (ligne de contact).
 *
 * Ce script repart de l'original (`verso-ancien-numero.png`), efface ces
 * deux textes par inpainting par diffusion (seule l'encre est remplacée,
 * les motifs du fond sont préservés) et écrit le fond « vierge » :
 *   - data/staff-cards/verso-fond-vierge.png
 *   - public/staff-cards/templates/verso.png
 *
 * La ligne de contact est ensuite réécrite par `verso-contact-draw.ps1`.
 *
 * Usage : node scripts/verso-contact-inpaint.cjs
 * ============================================================
 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'data', 'staff-cards', 'verso-ancien-numero.png');
const OUT = path.join(ROOT, 'public', 'staff-cards', 'templates', 'verso.png');
const CLEAN = path.join(ROOT, 'data', 'staff-cards', 'verso-fond-vierge.png');

const png = PNG.sync.read(fs.readFileSync(SRC));
const { width, data } = png;
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const at = (x, y) => {
  const i = (y * width + x) * 4;
  return lum(data[i], data[i + 1], data[i + 2]);
};

/**
 * Efface l'encre d'une zone par diffusion : chaque pixel masqué prend la
 * moyenne de ses voisins déjà valides (les motifs du fond sont conservés).
 */
function inpaint({ x0, x1, y0, y1, yAbove, yBelow, threshold }) {
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;

  // Référence de fond par colonne = la plus claire des deux lignes propres
  const ref = new Float32Array(w);
  for (let x = x0; x <= x1; x += 1) {
    ref[x - x0] = Math.max(at(x, yAbove), at(x, yBelow));
  }

  const mask = new Uint8Array(w * h);
  let masked = 0;
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      if (at(x, y) < ref[x - x0] - threshold) {
        mask[(y - y0) * w + (x - x0)] = 1;
        masked += 1;
      }
    }
  }

  // Dilatation 1 px (halo d'antialiasing)
  const dilated = mask.slice();
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      if (mask[j * w + i]) continue;
      let neighbour = false;
      for (let dj = -1; dj <= 1 && !neighbour; dj += 1) {
        for (let di = -1; di <= 1; di += 1) {
          if (di === 0 && dj === 0) continue;
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || ni >= w || nj < 0 || nj >= h) continue;
          if (mask[nj * w + ni]) {
            neighbour = true;
            break;
          }
        }
      }
      if (neighbour) {
        dilated[j * w + i] = 1;
        masked += 1;
      }
    }
  }

  const px = (i, j) => ((y0 + j) * width + (x0 + i)) * 4;
  let remaining = masked;
  let passes = 0;

  while (remaining > 0 && passes < 100) {
    passes += 1;
    const fill = [];
    for (let j = 0; j < h; j += 1) {
      for (let i = 0; i < w; i += 1) {
        if (!dilated[j * w + i]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let dj = -1; dj <= 1; dj += 1) {
          for (let di = -1; di <= 1; di += 1) {
            if (di === 0 && dj === 0) continue;
            const ni = i + di;
            const nj = j + dj;
            if (ni < 0 || ni >= w || nj < 0 || nj >= h) continue;
            if (dilated[nj * w + ni]) continue;
            const k = px(ni, nj);
            r += data[k];
            g += data[k + 1];
            b += data[k + 2];
            n += 1;
          }
        }
        if (n > 0) fill.push([i, j, Math.round(r / n), Math.round(g / n), Math.round(b / n)]);
      }
    }
    if (fill.length === 0) break;
    for (const [i, j, r, g, b] of fill) {
      const k = px(i, j);
      data[k] = r;
      data[k + 1] = g;
      data[k + 2] = b;
      dilated[j * w + i] = 0;
      remaining -= 1;
    }
  }

  // Léger lissage (le fond est lisse)
  const snapshot = Buffer.from(data);
  for (let y = y0 + 1; y < y1; y += 1) {
    for (let x = x0 + 1; x < x1; x += 1) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            sum += snapshot[((y + dy) * width + (x + dx)) * 4 + c];
          }
        }
        data[i + c] = Math.round(sum / 9);
      }
    }
  }

  console.log(`  zone x ${x0}..${x1} / y ${y0}..${y1} : ${masked} px effacés en ${passes} passes`);
}

// 1. Ligne « Academic Year: … » (mesurée : x 273..910, y 31..65)
inpaint({ x0: 255, x1: 930, y0: 24, y1: 75, yAbove: 18, yBelow: 82, threshold: 30 });

// 2. Ligne de contact « +228 … / 92 91 57 86 »
inpaint({ x0: 116, x1: 603, y0: 692, y1: 750, yAbove: 688, yBelow: 751, threshold: 30 });

fs.writeFileSync(OUT, PNG.sync.write(png));
fs.writeFileSync(CLEAN, PNG.sync.write(png));
console.log(`Fond vierge écrit : ${OUT}`);
console.log(`Copie de travail   : ${CLEAN}`);

