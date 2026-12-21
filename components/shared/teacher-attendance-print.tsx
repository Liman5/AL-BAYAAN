'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CalendarCheck, Printer, X } from 'lucide-react';
import type { PersonReport } from '@/lib/teacherAttendanceReport';
import { isInstalledAndroidApp } from '@/lib/androidAppDownload';
import {
  TEACHER_REPORT_NOTE, teacherReportDate, teacherReportMoney, teacherReportMonth,
  teacherReportPages, teacherReportPeriod, teacherReportStats, teacherScanLabels, teacherStatusText,
} from '@/lib/teacherAttendancePrint';
import s from './teacher-attendance-print.module.css';

export default function TeacherAttendancePrint({ people, month, onClose }: {
  people: PersonReport[];
  month: string;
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

  const monthLabel = teacherReportMonth(month);
  const print = () => {
    const before = document.title;
    document.title = 'AL-BAYAAN — Relevé de présence — ' + monthLabel;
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
          {people.flatMap(person => {
            const pages = teacherReportPages(person);
            return pages.map((days, index) => (
              <article className={s.sheet} key={person.id + ':' + index} aria-label={'Relevé de ' + person.name}>
                <header className={s.masthead}>
                  <div className={s.brand}><CalendarCheck size={16} aria-hidden="true" /> AL-BAYAAN</div>
                  <p className={s.kicker}>Suivi du personnel</p>
                  <h2>Relevé mensuel de présence</h2>
                </header>
                <dl className={s.metadata}>
                  <div><dt>Enseignant</dt><dd>{person.name}</dd></div>
                  <div><dt>Matricule</dt><dd>{person.matricule || '—'}</dd></div>
                  <div><dt>Période</dt><dd>{monthLabel}<small>{teacherReportPeriod(month)}</small></dd></div>
                </dl>

                {index === 0 && <section className={s.summary}>
                  <h3>01. Synthèse du mois</h3>
                  <dl className={s.metrics}>{teacherReportStats(person).map(([label, value]) => (
                    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                  ))}</dl>
                </section>}

                <section className={s.history}>
                  <h3>02. Historique journalier{index ? ' · suite' : ''}</h3>
                  {days.length ? (
                    <table className={s.roll}>
                      <colgroup><col className={s.dateCol}/><col className={s.statusCol}/><col className={s.sourceCol}/><col /></colgroup>
                      <thead><tr>{['Date', 'Statut', 'Source', 'Pointages QR'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                      <tbody>{days.map(day => (
                        <tr key={day.date}>
                          <td>{teacherReportDate(day.date)}</td>
                          <td><span className={s.status} data-status={day.status}>{teacherStatusText[day.status]}</span></td>
                          <td>{day.source === 'manual' ? 'Administration' : 'Scanner QR'}</td>
                          <td>{teacherScanLabels(day).join(' · ') || '—'}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  ) : <p className={s.empty}>Aucune journée renseignée pour ce mois.</p>}
                </section>

                {index === pages.length - 1 && !!person.penalties.length && (
                  <section className={s.penalties}>
                    <h3>03. Pénalités proposées</h3>
                    <ul>{person.penalties.map(p => (
                      <li key={p.periodStart + ':' + p.periodEnd}>
                        <span>Du {teacherReportDate(p.periodStart)} au {teacherReportDate(p.periodEnd)} · {p.absenceCount} absence(s) confirmée(s)</span>
                        <strong>{teacherReportMoney(p.amount)}</strong>
                      </li>
                    ))}</ul>
                    <p>Ces propositions ne constituent pas une retenue confirmée.</p>
                  </section>
                )}
                <footer className={s.footer}>
                  <p>{TEACHER_REPORT_NOTE}</p>
                  <div>AL-BAYAAN · {monthLabel}<span>Page {index + 1} / {pages.length}</span></div>
                </footer>
              </article>
            ));
          })}
        </div>
      </dialog>
    </div>,
    document.body,
  );
}
