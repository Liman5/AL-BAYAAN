export const BULLETIN_PRINT_HOST = 'albayaan-bulletin-print-sheet';

// Existing APKs route this exact, gesture-only navigation to Android PrintManager.
export const ANDROID_SYSTEM_PRINT_PATH = '/__native/print-attendance';

export function hasNativeBulletinPrint(userAgent: string) {
  return /\bALBAYAAN-Android\/[\d.]+/i.test(userAgent) && /\bALBAYAAN-NativePrint\/1\b/.test(userAgent);
}

export function bulletinShadowStyles(templateStyles: string) {
  return templateStyles
    .replace(/:root\s*\{/g, ':host{')
    .replace(/\bbody\s*\{(?=font-family:)/g, ':host{')
    .replace(/@page\s*\{[^}]*\}/g, '')
    + '\n@media print { .page { margin: 0; box-shadow: none; page-break-after: auto; break-after: auto; } }';
}

// Use only the rendered pages of the already-authorized preview. Copy its
// presentation, not the scripts or an additional source of student data.
export function prepareBulletinPrint(preview: Document, target: Document, expectedCount: number) {
  const pages = [...preview.querySelectorAll('#root > section.page')];
  const css = preview.querySelector('head style')?.textContent;
  if (!pages.length || !css || pages.length !== expectedCount) return null;
  const host = target.createElement('div');
  host.id = BULLETIN_PRINT_HOST;
  host.setAttribute('aria-hidden', 'true');
  const styles = bulletinShadowStyles(css);
  const images: HTMLImageElement[] = [];
  for (const page of pages) {
    // Put page breaks on ordinary DOM blocks so WebView can paginate them.
    const sheet = target.createElement('div');
    sheet.className = 'albayaan-bulletin-print-page';
    const shadow = sheet.attachShadow({ mode: 'open' });
    const style = target.createElement('style');
    style.textContent = styles;
    shadow.append(style, target.importNode(page, true));
    images.push(...shadow.querySelectorAll('img'));
    host.append(sheet);
  }
  target.body.append(host);
  const ready = Promise.all(images.map(img => img.decode().catch(() => undefined)));
  return { host, ready, pageCount: pages.length };
}
