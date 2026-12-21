import { attendanceMonths, type AttendanceYear } from './studentAttendanceReport';
import { proposePenalties, totals, type Day, type Rule } from './teacherAttendanceReport';

export type TeacherSchoolYear = AttendanceYear & { active: boolean };
export type AnnualSummary = ReturnType<typeof totals> & { proposedAmount: number };
export type TeacherAnnualMonth = AnnualSummary & { month: string };
export type TeacherAnnualReport = {
  id: string;
  name: string;
  matricule: string;
  months: TeacherAnnualMonth[];
  annual: AnnualSummary;
};
export type TeacherAnnualData = { year: TeacherSchoolYear; teachers: TeacherAnnualReport[] };

export function summarizeTeacherYear(
  year: AttendanceYear,
  allDays: Day[],
  rules: Rule[],
  today: string,
): Pick<TeacherAnnualReport, 'months' | 'annual'> {
  const recorded = allDays.filter(day => day.date >= year.from && day.date <= year.to && day.date <= today);
  const months = attendanceMonths(year).map(month => {
    const monthlyDays = recorded.filter(day => day.date.startsWith(month + '-'));
    const monthly = totals(monthlyDays);
    // Match the monthly attendance report: a weekly proposal belongs to the month
    // containing its Sunday. Do not create proposals for incomplete periods.
    const proposedAmount = proposePenalties(month, rules, allDays, today)
      .filter(row => row.periodEnd >= year.from && row.periodEnd <= year.to)
      .reduce((sum, row) => sum + row.amount, 0);
    return { month, ...monthly, proposedAmount };
  });
  return {
    months,
    annual: { ...totals(recorded), proposedAmount: months.reduce((sum, row) => sum + row.proposedAmount, 0) },
  };
}
