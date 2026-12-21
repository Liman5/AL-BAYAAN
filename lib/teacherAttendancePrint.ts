const dateFormatter = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeZone: 'Africa/Lome' });
const monthFormatter = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'Africa/Lome' });
const numberFormatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export const teacherReportDate = (date: string) => dateFormatter.format(new Date(date + 'T00:00:00Z'));
export const teacherReportMonth = (month: string) => monthFormatter.format(new Date(month + '-01T00:00:00Z'));
export const teacherReportMoney = (amount: number) => numberFormatter.format(amount) + ' FCFA';
