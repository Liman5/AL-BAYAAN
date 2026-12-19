export type Status = 'present' | 'late' | 'absent' | 'excused';
export type Cadence = 'weekly' | 'monthly';
export type Rule = { effectiveFrom: string; cadence: Cadence; threshold: number; amount: number; enabled: boolean };
export type Scan = { date: string; status: 'present' | 'late'; session: string; scannedAt: string };
export type Mark = { date: string; status: Status | 'unrecorded'; note: string };
export type Day = { date: string; status: Status; source: 'manual' | 'qr'; note: string; scans: Scan[] };
export type Penalty = { periodStart: string; periodEnd: string; absenceCount: number; amount: number };
export type PersonReport = { id: string; name: string; matricule: string; days: Day[]; totals: ReturnType<typeof totals>; penalties: Penalty[] };
export type Report = { month: string; teachers: PersonReport[]; rule: Rule | null };

export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0,10) === value;
}
export function isMonth(month: unknown): month is string {
  return typeof month === 'string' && /^(20\d{2})-(0[1-9]|1[0-2])$/.test(month);
}
export const schoolToday = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Lome',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function shiftDate(value: string, offset: number) {
  const date = new Date(value + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0,10);
}
export function monthBounds(month: string) {
  const start = month + '-01';
  const next = new Date(start + 'T00:00:00Z');
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { start, end: shiftDate(next.toISOString().slice(0,10), -1) };
}
export function buildDays(scans: Scan[], marks: Mark[]): Day[] {
  const days = new Map<string, Day>();
  const seen = new Set<string>();
  for (const scan of [...scans].sort((a,b)=>a.scannedAt.localeCompare(b.scannedAt))) {
    const key = scan.date + ':' + scan.session;
    if (seen.has(key) || !isDay(scan.date) || !['present','late'].includes(scan.status)) continue;
    seen.add(key);
    const existing = days.get(scan.date);
    if (existing) {
      existing.scans.push(scan);
      if (scan.status === 'late') existing.status = 'late';
    } else days.set(scan.date, { date:scan.date, status:scan.status, source:'qr', note:'', scans:[scan] });
  }
  for (const mark of marks) {
    if (mark.status === 'unrecorded' || !isDay(mark.date)) continue;
    days.set(mark.date, { ...mark, status:mark.status, source:'manual', scans:days.get(mark.date)?.scans ?? [] });
  }
  return [...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function totals(days: Day[]) {
  const count = { present:0, late:0, absent:0, excused:0 };
  for (const day of days) count[day.status]++;
  const attended = count.present + count.late;
  return { ...count, attended, recorded:days.length, rate:days.length ? attended / days.length * 100 : null };
}
export function proposePenalties(month: string, rules: Rule[], days: Day[], today: string): Penalty[] {
  const {start,end} = monthBounds(month);
  const ordered = [...rules].sort((a,b)=>b.effectiveFrom.localeCompare(a.effectiveFrom));
  const ruleAt = (value: string) => ordered.find(rule=>rule.effectiveFrom<=value);
  const windows = [{ start,end,cadence:'monthly' as const }];
  const periods: { start:string;end:string;cadence:Cadence }[] = [...windows];
  for (let date=start; date<=end; date=shiftDate(date,1)) {
    if (new Date(date+'T00:00:00Z').getUTCDay() === 0) periods.push({start:shiftDate(date,-6),end:date,cadence:'weekly'});
  }
  return periods.flatMap(period=>{
    if (period.end >= today) return [];
    const rule = ruleAt(period.start);
    if (!rule?.enabled || rule.cadence !== period.cadence || ruleAt(period.end) !== rule) return [];
    const absenceCount = days.filter(day=>day.date>=period.start && day.date<=period.end && day.source==='manual' && day.status==='absent').length;
    return absenceCount >= rule.threshold ? [{periodStart:period.start,periodEnd:period.end,absenceCount,amount:rule.amount}] : [];
  }).sort((a,b)=>a.periodEnd.localeCompare(b.periodEnd));
}
export function validRuleBody(body: any): body is {cadence:Cadence;threshold:number;amount:number;enabled:boolean} {
  return typeof body?.enabled === 'boolean' && ['weekly','monthly'].includes(body.cadence)
    && Number.isInteger(body.threshold) && body.threshold>=1 && body.threshold<=(body.cadence==='weekly'?7:31)
    && Number.isInteger(body.amount) && body.amount>=1 && body.amount<=10000000;
}
