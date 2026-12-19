export const SCANNER_SESSIONS = [
  { key: 'morning', label: 'Matin', start: '07:00', lateAfter: '07:30' },
  { key: 'afternoon', label: 'Après-midi', start: '13:30', lateAfter: '14:00' },
  { key: 'evening', label: 'Soir', start: '17:00', lateAfter: '17:30' },
] as const;

export type ScannerSession = typeof SCANNER_SESSIONS[number]['key'];
export type ScannerWindow = { start: string; lateAfter: string };
export type ScannerSchedule = Partial<Record<ScannerSession, ScannerWindow>>;
export type ScannerScheduleDraft = Record<ScannerSession, ScannerWindow & { enabled: boolean }>;
export const SCANNER_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateScannerSchedule(value: unknown): ScannerSchedule {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Horaires par session invalides.');
  }
  if (Object.keys(value).some((key) => !SCANNER_SESSIONS.some((session) => session.key === key))) {
    throw new Error('Session inconnue dans les horaires.');
  }
  const input = value as Record<string, unknown>;
  const result: ScannerSchedule = {};
  let previous: ScannerWindow | null = null;
  for (const session of SCANNER_SESSIONS) {
    const slot = input[session.key];
    if (slot === undefined) continue;
    if (!slot || typeof slot !== 'object' || Array.isArray(slot)) {
      throw new Error(`${session.label} : horaires invalides.`);
    }
    const { start, lateAfter } = slot as Partial<ScannerWindow>;
    if (typeof start !== 'string' || typeof lateAfter !== 'string' ||
      !SCANNER_TIME.test(start) || !SCANNER_TIME.test(lateAfter) || start >= lateAfter) {
      throw new Error(`${session.label} : renseignez une ouverture avant le début des retards.`);
    }
    if (previous && start <= previous.lateAfter) {
      throw new Error(`${session.label} : l’ouverture doit suivre l’heure de retard de la session précédente.`);
    }
    result[session.key] = { start, lateAfter };
    previous = result[session.key]!;
  }
  if (!previous) throw new Error('Activez au moins une session.');
  return result;
}

export function scannerScheduleDraft(
  saved: ScannerSchedule | null, legacySession: string, start: string, lateAfter: string,
): ScannerScheduleDraft {
  const fallback = SCANNER_SESSIONS.some((item) => item.key === legacySession) ? legacySession : 'morning';
  return Object.fromEntries(SCANNER_SESSIONS.map((item) => {
    const slot = saved?.[item.key];
    const isLegacy = !saved && item.key === fallback;
    return [item.key, {
      enabled: Boolean(slot || isLegacy),
      start: (slot?.start ?? (isLegacy ? start : item.start)).slice(0, 5),
      lateAfter: (slot?.lateAfter ?? (isLegacy ? lateAfter : item.lateAfter)).slice(0, 5),
    }];
  })) as ScannerScheduleDraft;
}
