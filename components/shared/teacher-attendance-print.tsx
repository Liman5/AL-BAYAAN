'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CalendarCheck, Printer, X } from 'lucide-react';
import type { TeacherAnnualData } from '@/lib/teacherAnnualAttendance';
import { isInstalledAndroidApp } from '@/lib/androidAppDownload';
import { teacherReportDate, teacherReportMoney, teacherReportMonth } from '@/lib/teacherAttendancePrint';
import s from './teacher-attendance-print.module.css';

const formatRate = (rate: number | null) => rate === null ? '—' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(rate) + ' %';
const columns = ['Mois', 'Présences', 'Retards', 'Absences', 'Excusées', 'Jours saisis', 'Taux', 'Retenue proposée'];

export default function TeacherAttendancePrint({ report, onClose }: {
  report: TeacherAnnualData;
  onClose: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const isAndroidApp = isInstalledAndroidApp(userAgent);
  const supportsNativePrint = isAndroidApp && /\bALBAYAAN-NativePrint\/1\b/.test(userAgent);

  useEffect(() => {
    const dialog = modal.current;
    const layer = root.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const snapshot = Array.from(document.body.children)
      .filter((node): node is HTMLElement => node instanceof HTMLElement && node !== layer && !node.matches('script,style,link'))
      .map(node => ({ node, inert: node.inert }));
    for (const { node } of snapshot) node.inert = true;
    const top = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (dialog && !dialog.open) dialog.show();
    closeButton.current?.focus();
    return () => {
      dialog?.close();
      document.body.style.overflow = top;
      for (const { node, inert } of snapshot) node.inert = inert;
      previous?.focus();
    };
  }, []);

  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const { year, teachers } = report;
  const print = () => {
    const before = document.title;
    document.title = 'AL-BAYAAN — Relevé annuel de présence — ' + year.name;
    const restore = () => { document.title = before; };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
    restore();
  };

  return createPortal(
    <div id="teacher-attendance-print-root" ref={root} className={s.layer}>
      <dialog ref={modal} className={s.dialog} aria-modal="true" aria-labelledby="teacher-attendance-print-title">
        <div className={s.toolbar}>
          <div>
            <p className={s.eyebrow}>Impression</p>
            <h2 id="teacher-attendance-print-title">Aperçu du relevé</h2>
          </div>
          <div className={s.toolbarActions}>
            {supportsNativePrint && <a href="/__native/print-attendance" className={s.printButton}><Printer size={16} aria-hidden="true" /> Imprimer / PDF</a>}
            {!isAndroidApp && <button type="button" className={s.printButton} onClick={print}><Printer size={16} aria-hidden="true" /> Imprimer / PDF</button>}
            <button type="button" className={s.closeButton} aria-label="Fermer l’aperçu" onClick={onClose} ref={closeButton}><X size={20} /></button>
          </div>
          {isAndroidApp && !supportsNativePrint && <p className={s.help}>Pour imprimer ou enregistrer en PDF, mettez à jour l’application AL-BAYAAN.</p>}
        </div>
        <div className={s.sheets}>
          {teachers.map(person => (
            <article className={s.sheet} key={person.id} aria-label={'Relevé de ' + person.name}>
              <header className={s.masthead}>
                <div className={s.brand}><CalendarCheck size={16} aria-hidden="true" /> AL-BAYAAN</div>
                <p className={s.kicker}>Suivi du personnel</p>
                <h2>Relevé annuel de présence</h2>
              </header>
              <dl className={s.metadata}>
                <div><dt>Enseignant</dt><dd>{person.name}</dd></div>
                <div><dt>Matricule</dt><dd>{person.matricule || '—'}</dd></div>
                <div><dt>Année scolaire</dt><dd>{year.name}<small>Du {teacherReportDate(year.from)} au {teacherReportDate(year.to)}</small></dd></div>
              </dl>
              <section className={s.history}>
                <h3>Bilan par mois</h3>
                <table className={s.roll}>
                  <colgroup><col className={s.monthCol}/><col/><col/><col/><col/><col/><col/><col className={s.amountCol}/></colgroup>
                  <thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                  <tbody>{person.months.map(row => (
                    <tr key={row.month}>
                      <th scope="row">{teacherReportMonth(row.month)}</th><td>{row.attended}</td><td>{row.late}</td>
                      <td>{row.absent}</td><td>{row.excused}</td><td>{row.recorded}</td>
                      <td>{formatRate(row.rate)}</td><td>{teacherReportMoney(row.proposedAmount)}</td>
                    </tr>
                  ))}</tbody>
                  <tfoot><tr>
                    <th scope="row">Total annuel</th><td>{person.annual.attended}</td><td>{person.annual.late}</td>
                    <td>{person.annual.absent}</td><td>{person.annual.excused}</td><td>{person.annual.recorded}</td>
                    <td>{formatRate(person.annual.rate)}</td><td>{teacherReportMoney(person.annual.proposedAmount)}</td>
                  </tr></tfoot>
                </table>
                {!person.annual.recorded && <p className={s.empty}>Aucune journée renseignée sur cette année scolaire.</p>}
              </section>
              <footer className={s.footer}>
                <p>Absences : absences confirmées, hors absences excusées. Le taux correspond aux présences (retards inclus) rapportées aux jours renseignés. Sans jour renseigné, le taux n’est pas calculé.</p>
                <p>Les retenues sont des propositions selon la règle applicable. Une semaine à cheval est rattachée au mois de son dimanche. Aucune retenue n’est appliquée par ce relevé.</p>
                <div>AL-BAYAAN · {year.name}<span>Relevé enseignant</span></div>
              </footer>
            </article>
          ))}
        </div>
      </dialog>
    </div>,
    document.body,
  );
}
