/**
 * ============================================================
 * AL-BAYAAN — Verso de la carte : effacement de la ligne de contact
 *
 * Le verso d'origine contenait « +228 71 78 36 23 / 92 91 57 86 ».
 * Ce script reconstruit le fond à l'endroit de cette ligne (inpainting
 * par diffusion : seule l'encre est remplacée, les vagues du fond sont
 * préservées) et écrit :
 *   - data/staff-cards/verso-fond-vierge.png  (fond sans la ligne)
 *   - public/staff-cards/templates/verso.png  (fond sans la ligne)
 *
 * La nouvelle ligne est ensuite dessinée par `verso-contact-draw.ps1`.
 * Source : data/staff-cards/verso-ancien-numero.png (original conservé).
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

const X0 = 116;
const X1 = 603;
const Y0 = 692;
const Y1 = 750;
const Y_ABOVE = 688;
const Y_BELOW = 751;

const w = X1 - X0 + 1;
const h = Y1 - Y0 + 1;

// Référence de fond par colonne = la plus claire des deux lignes propres
const ref = new Float32Array(w);
for (let x = X0; x <= X1; x += 1) {
  ref[x - X0] = Math.max(at(x, Y_ABOVE), at(x, Y_BELOW));
}

// Masque de l'encre
const mask = new Uint8Array(w * h);
let masked = 0;
for (let y = Y0; y <= Y1; y += 1) {
  for (let x = X0; x <= X1; x += 1) {
    if (at(x, y) < ref[x - X0] - 30) {
      mask[(y - Y0) * w + (x - X0)] = 1;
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

console.log(`Pixels d'encre masqués : ${masked}`);

// Diffusion : chaque pixel masqué prend la moyenne de ses voisins valides
const px = (i, j) => ((Y0 + j) * width + (X0 + i)) * 4;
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

// Léger lissage 3x3 (le fond est lisse)
const snapshot = Buffer.from(data);
for (let y = Y0 + 1; y < Y1; y += 1) {
  for (let x = X0 + 1; x < X1; x += 1) {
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

fs.writeFileSync(OUT, PNG.sync.write(png));
fs.writeFileSync(CLEAN, PNG.sync.write(png));
console.log(`Inpainting : ${passes} passes → ${OUT} et ${CLEAN}`);
