'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CalendarCheck, Printer } from 'lucide-react';
import { getSessionHeaders } from '@/services/auth.service';
import { isMonth, schoolToday, type Day, type PersonReport, type Report, type Rule } from '@/lib/teacherAttendanceReport';

import type { TeacherAnnualData, TeacherSchoolYear } from '@/lib/teacherAnnualAttendance';
import TeacherAttendancePrint from './teacher-attendance-print';

const statusText={present:'Présent',late:'Retard',absent:'Absence confirmée',excused:'Absence excusée'};
const sessions:Record<string,string>={morning:'Matin',afternoon:'Après-midi',evening:'Soir'};
const field='rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const button='inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50';
const money=(value:number)=>new Intl.NumberFormat('fr-FR').format(value)+' FCFA';
const dateLabel=(date:string)=>new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeZone:'Africa/Lome'}).format(new Date(date+'T00:00:00Z'));
const timeLabel=(time:string)=>Number.isNaN(Date.parse(time))?'':new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Lome'}).format(new Date(time));
const scanText=(day:Day)=>day.scans.map(scan=>(sessions[scan.session]||scan.session)+' '+timeLabel(scan.scannedAt)+(scan.status==='late'?' (retard)':'')).join(' · ');
const explanation='Une ligne par journée renseignée. Les jours sans pointage ni confirmation ne sont pas comptés. Les retards comptent comme présence. Une saisie administrative prime sur le scanner.';
function stats(person:PersonReport){
  const t=person.totals;
  return [['Présences (retards inclus)',t.attended],['Retards',t.late],['Absences confirmées',t.absent],['Absences excusées',t.excused],['Jours renseignés',t.recorded],
    ['Taux',t.rate===null?'—':new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1}).format(t.rate)+' %']] as [string,string|number][];
}
function row(day:Day){
  return [dateLabel(day.date),statusText[day.status],day.source==='manual'?'Administration':'Scanner QR',scanText(day)||'—'];
}
export default function TeacherAttendancePanel({mode,profileId}:{mode:'center'|'admin'|'teacher';profileId?:string}){
  const [preview, setPreview] = useState<TeacherAnnualData | null>(null);
  const [years, setYears] = useState<TeacherSchoolYear[]>([]);
  const [yearId, setYearId] = useState('');
  const [annualError, setAnnualError] = useState('');
  const [annualBusy, setAnnualBusy] = useState(false);
  const [yearsLoading, setYearsLoading] = useState(true);
  const [month,setMonth]=useState(schoolToday().slice(0,7));
  const [data,setData]=useState<Report|null>(null);
  const [choice,setChoice]=useState('');
  const [reload,setReload]=useState(0);
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [rule,setRule]=useState<Omit<Rule,'effectiveFrom'>>({enabled:false,cadence:'weekly',threshold:3,amount:1000});
  const [date,setDate]=useState(schoolToday());
  const [status,setStatus]=useState('present');
  const [note,setNote]=useState('');
  const endpoint=mode==='teacher'?'/api/teacher/my-attendance':'/api/admin/teacher-attendance';
  const person=mode==='center'?data?.teachers.find(item=>item.id===choice):data?.teachers[0];
  const activeDay=person?.days.find(day=>day.date===date);
  const sameMonth=data?.month===month;

  useEffect(()=>{
    if(!isMonth(month)) return;
    const controller=new AbortController();
    setLoading(true); setError(''); setData(null);
    (async()=>{
      try{
        const params=new URLSearchParams({month});
        if(mode==='admin'&&profileId) params.set('profileId',profileId);
        const response=await fetch(endpoint+'?'+params,{headers:await getSessionHeaders(),signal:controller.signal,cache:'no-store'});
        const payload=await response.json();
        if(!response.ok||!payload.success) throw new Error(payload.message||'Relevé indisponible.');
        if(controller.signal.aborted) return;
        const next=payload.data as Report;
        setData(next);
        if(next.rule) setRule(next.rule);
        setChoice(prev=>next.teachers.some(t=>t.id===prev)?prev:(next.teachers[0]?.id??''));
      }catch(e){if(!controller.signal.aborted) setError(e instanceof Error?e.message:'Relevé indisponible.');}
      finally{if(!controller.signal.aborted) setLoading(false);}
    })();
    return ()=>controller.abort();
  },[endpoint,mode,month,profileId,reload]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch(endpoint + '?view=years', {
          headers: await getSessionHeaders(), signal: controller.signal, cache: 'no-store',
        });
        const payload = await response.json();
        if (!response.ok || !payload.success || !Array.isArray(payload.data?.years)) throw new Error('Années scolaires indisponibles.');
        if (controller.signal.aborted) return;
        const items: TeacherSchoolYear[] = payload.data.years;
        setYears(items);
        setYearId(items.find(item => item.active)?.id || items[0]?.id || '');
      } catch {
        if (!controller.signal.aborted) setAnnualError('Impossible de charger les années scolaires.');
      } finally {
        if (!controller.signal.aborted) setYearsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [endpoint]);

  async function openAnnualReport(all: boolean) {
    if (!yearId || annualBusy) return;
    const selectedProfile = mode === 'admin' ? profileId : mode === 'center' && !all ? choice : undefined;
    if ((mode === 'admin' || mode === 'center' && !all) && !selectedProfile) return;
    setAnnualBusy(true); setAnnualError('');
    try {
      const query = new URLSearchParams({ yearId, ...(selectedProfile ? { profileId: selectedProfile } : {}) });
      const response = await fetch(endpoint + '?' + query, { headers: await getSessionHeaders(), cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok || !payload.success || !Array.isArray(payload.data?.teachers)) throw new Error(payload.message || 'Relevé annuel indisponible.');
      if (!payload.data.teachers.length) throw new Error('Aucun enseignant à imprimer.');
      setPreview(payload.data as TeacherAnnualData);
    } catch (error) {
      setAnnualError(error instanceof Error ? error.message : 'Relevé annuel indisponible.');
    } finally { setAnnualBusy(false); }
  }

  async function save(body:object,message:string){
    setError('');setNotice('');setSaving(true);
    try{
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...await getSessionHeaders()},body:JSON.stringify(body)});
      const payload=await response.json();
      if(!response.ok||!payload.success) throw new Error(payload.message||'Enregistrement impossible.');
      setNotice(message);setReload(n=>n+1);
    }catch(e){setError(e instanceof Error?e.message:'Enregistrement impossible.');}
    finally{setSaving(false);}
  }
  function saveMark(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!person||!sameMonth||!date.startsWith(month+'-')) return;
    void save({action:'mark',profileId:person.id,date,status,note},'Journée enregistrée.');
  }
  function chooseDate(value:string){
    setDate(value);
    const day=person?.days.find(item=>item.date===value);
    setStatus(day?.status??'present');setNote(day?.note??'');
  }
  return <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
    <header>
      <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><CalendarCheck size={20} className="text-emerald-700"/>{mode==='center'?'Centre de contrôle de présence':mode==='teacher'?'Mon relevé de présence':'Relevé de présence de l’enseignant'}</h2>
      <p className="mt-1 text-sm text-slate-600">{explanation}</p>
    </header>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm font-medium">Mois du relevé<input type="month" value={month} min="2000-01" max={schoolToday().slice(0,7)} onChange={e=>{const next=e.target.value;setMonth(next);setNotice('');if(isMonth(next)) chooseDate(next+'-01');}} className={field}/></label>
      {mode==='center'&&<label className="grid gap-1 text-sm font-medium">Enseignant<select value={choice} onChange={e=>{setChoice(e.target.value);setStatus('present');setNote('');}} className={field} disabled={!data?.teachers.length}>
        {data?.teachers.map(t=><option key={t.id} value={t.id}>{t.name}{t.matricule?' · '+t.matricule:''}</option>)}
      </select></label>}
    </div>
    <section className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3" aria-label="Impression annuelle">
      <div>
        <h3 className="text-sm font-bold text-emerald-950">Relevé annuel à imprimer</h3>
        <p className="mt-1 text-xs text-slate-600">Une feuille A4 par enseignant, avec le récapitulatif de tous les mois de l’année scolaire.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm font-medium">Année scolaire du relevé
          <select className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={yearId}
            disabled={yearsLoading || annualBusy || !years.length} onChange={event => { setYearId(event.target.value); setAnnualError(''); }}>
            {!years.length && <option value="">{yearsLoading ? 'Chargement…' : 'Aucune année disponible'}</option>}
            {years.map(year => <option key={year.id} value={year.id}>{year.name}</option>)}
          </select>
        </label>
        <button type="button" className={button} disabled={!yearId || annualBusy || (mode === 'center' && !choice) || (mode === 'admin' && !profileId)}
          onClick={() => void openAnnualReport(false)}><Printer size={16} aria-hidden="true"/> Imprimer le relevé annuel</button>
        {mode === 'center' && <button type="button" className={button} disabled={!yearId || annualBusy}
          onClick={() => void openAnnualReport(true)}><Printer size={16} aria-hidden="true"/> Imprimer tous les enseignants</button>}
      </div>
      {annualBusy && <p role="status" className="text-xs text-slate-700">Préparation du relevé annuel…</p>}
      {annualError && <p role="alert" className="text-sm text-red-800">{annualError}</p>}
    </section>
    {preview && <TeacherAttendancePrint report={preview} onClose={() => setPreview(null)}/>}
    {loading&&<p role="status" className="text-sm text-slate-600">Chargement du relevé…</p>}
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {sameMonth&&!data?.teachers.length&&<p className="text-sm text-slate-600">Aucun enseignant rattaché à cette école.</p>}
    {sameMonth&&person&&<>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">{stats(person).map(([label,value])=><div className="rounded-lg bg-slate-50 p-3" key={label}><p className="text-xs text-slate-600">{label}</p><p className="text-lg font-bold">{value}</p></div>)}</div>
      <div className="overflow-x-auto">
        {person.days.length?<table className="w-full text-left text-sm"><thead className="bg-slate-50"><tr>{['Date','État','Source','Pointages QR'].map(label=><th scope="col" className="p-2" key={label}>{label}</th>)}</tr></thead><tbody>
          {person.days.map(day=><tr key={day.date} className="border-b border-slate-100">{row(day).map((value,i)=><td key={i} className="p-2">{value}</td>)}</tr>)}
        </tbody></table>:<p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Aucune journée renseignée pour ce mois.</p>}
      </div>
      {!!person.penalties.length&&<div className="space-y-1 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
        <strong>Pénalités proposées par la règle</strong>
        {person.penalties.map(p=><p key={p.periodStart}>{dateLabel(p.periodStart)} au {dateLabel(p.periodEnd)} : {p.absenceCount} absence(s) confirmée(s), {money(p.amount)}.</p>)}
        <p>Ce relevé ne confirme pas une retenue. L’administration valide la pénalité dans Paiements.</p>
      </div>}
    </>}
    {mode!=='teacher'&&sameMonth&&person&&<form onSubmit={saveMark} className="space-y-3 rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold">Confirmer ou corriger une journée</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Date<input required type="date" className={field} value={date} min={month+'-01'} max={month===schoolToday().slice(0,7)?schoolToday():monthEnd(month)} onChange={e=>chooseDate(e.target.value)}/></label>
        <label className="grid gap-1 text-sm">Statut<select className={field} value={status} onChange={e=>setStatus(e.target.value)}>
          {Object.entries(statusText).map(([key,label])=><option key={key} value={key}>{label}</option>)}<option value="unrecorded">Retirer la confirmation manuelle</option>
        </select></label>
      </div>
      {status==='absent'&&activeDay?.scans.length?<p className="text-sm font-medium text-amber-800">Des scans existent ce jour-là. Vérifiez le motif avant de confirmer l’absence.</p>:null}
      <label className="grid gap-1 text-sm">Motif {status==='absent'?'(obligatoire)':'(facultatif)'}<input className={field} value={note} maxLength={300} required={status==='absent'} onChange={e=>setNote(e.target.value)}/></label>
      <button className={button} type="submit" disabled={saving||!date.startsWith(month+'-')}>Enregistrer la journée</button>
    </form>}
    {mode==='center'&&sameMonth&&<form className="space-y-3 rounded-xl border border-slate-200 p-4" onSubmit={e=>{e.preventDefault();void save({...rule,action:'rule'},'Règle enregistrée. Elle sera utilisée pour les périodes complètes suivantes.');}}>
      <h3 className="font-semibold">Règle de pénalité</h3>
      <p className="text-sm text-slate-600">Le montant est proposé une seule fois par période terminée, au-delà du seuil ou dès qu’il est atteint. Une semaine va du lundi au dimanche et figure dans le mois de son dimanche. La règle ne modifie pas les périodes passées.</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rule.enabled} onChange={e=>setRule({...rule,enabled:e.target.checked})}/> Activer les propositions de pénalité</label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">Période<select className={field} value={rule.cadence} onChange={e=>{const cadence=e.target.value as Rule['cadence'];setRule({...rule,cadence,threshold:Math.min(rule.threshold,cadence==='weekly'?7:31)});}}><option value="weekly">Semaine</option><option value="monthly">Mois</option></select></label>
        <label className="grid gap-1 text-sm">Absences confirmées<input className={field} required type="number" min="1" max={rule.cadence==='weekly'?7:31} value={rule.threshold||''} onChange={e=>setRule({...rule,threshold:Number(e.target.value)})}/></label>
        <label className="grid gap-1 text-sm">Montant par période (FCFA)<input className={field} required type="number" min="1" max="10000000" value={rule.amount||''} onChange={e=>setRule({...rule,amount:Number(e.target.value)})}/></label>
      </div>
      <button className={button} type="submit" disabled={saving}>Enregistrer la règle</button>
    </form>}
  </section>;
}
function monthEnd(month:string){
  const date=new Date(month+'-01T00:00:00Z'); date.setUTCMonth(date.getUTCMonth()+1,0);
  return date.toISOString().slice(0,10);
}
