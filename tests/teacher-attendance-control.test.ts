import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDays, isDay, isMonth, monthBounds, proposePenalties, totals, validRuleBody, type Rule } from '../lib/teacherAttendanceReport';

const weekly:Rule={effectiveFrom:'2026-11-01',enabled:true,cadence:'weekly',threshold:3,amount:1000};
test('daily report deduplicates sessions and counts scans, confirmed absences and excuses separately',()=>{
  const days=buildDays([
    {date:'2026-12-01',session:'morning',status:'present',scannedAt:'2026-12-01T07:00:00Z'},
    {date:'2026-12-01',session:'morning',status:'late',scannedAt:'2026-12-01T08:00:00Z'},
    {date:'2026-12-01',session:'afternoon',status:'late',scannedAt:'2026-12-01T14:00:00Z'},
    {date:'2026-12-02',session:'morning',status:'present',scannedAt:'2026-12-02T07:00:00Z'},
    {date:'2026-12-04',session:'afternoon',status:'present',scannedAt:'2026-12-04T13:00:00Z'},
  ],[
    {date:'2026-12-02',status:'absent',note:'Vérifié'},
    {date:'2026-12-03',status:'excused',note:'Justifié'},
    {date:'2026-12-04',status:'unrecorded',note:''},
  ]);
  assert.equal(days[0].scans.length,2);
  assert.equal(days[1].source,'manual');
  assert.equal(days[1].scans.length,1);
  assert.equal(days[3].source,'qr');
  assert.deepEqual(totals(days),{present:1,late:1,absent:1,excused:1,attended:2,recorded:4,rate:50});
  assert.equal(totals([]).rate,null);
});
test('one weekly penalty across month boundary, after Sunday only, never for missing scans',()=>{
  const days=buildDays([],['2026-09-28','2026-09-29','2026-10-01','2026-10-02'].map(date=>({date,status:'absent',note:'Confirmé'})));
  const rule={...weekly,effectiveFrom:'2026-09-01'};
  assert.deepEqual(proposePenalties('2026-09',[rule],days,'2026-10-05'),[]);
  assert.deepEqual(proposePenalties('2026-10',[rule],days,'2026-10-04'),[]);
  assert.deepEqual(proposePenalties('2026-10',[rule],days,'2026-10-05'),[{periodStart:'2026-09-28',periodEnd:'2026-10-04',absenceCount:4,amount:1000}]);
  assert.deepEqual(proposePenalties('2026-10',[rule],[],'2026-10-05'),[]);
  assert.deepEqual(proposePenalties('2026-10',[rule],days.slice(0,2),'2026-10-05'),[]);
});
test('monthly threshold configurable; future and transition periods are not penalized',()=>{
  const marks=Array.from({length:10},(_,i)=>({date:'2026-12-'+String(i+1).padStart(2,'0'),status:'absent' as const,note:'Confirmé'}));
  const days=buildDays([],marks);
  const month={...weekly,cadence:'monthly' as const,threshold:10,amount:2500};
  assert.deepEqual(proposePenalties('2026-12',[month],days,'2026-12-31'),[]);
  assert.equal(proposePenalties('2026-12',[month],days,'2027-01-01')[0]?.amount,2500);
  assert.deepEqual(proposePenalties('2026-12',[month,{...month,effectiveFrom:'2026-12-15',enabled:false}],days,'2027-01-01'),[]);
});
test('dates and rules reject impossible days, invalid thresholds and fractional FCFA',()=>{
  assert.equal(isDay('2026-02-29'),false);
  assert.equal(isDay('2028-02-29'),true);
  assert.equal(isMonth('2026-13'),false);
  assert.equal(monthBounds('2028-02').end,'2028-02-29');
  assert.equal(validRuleBody({...weekly,threshold:8}),false);
  assert.equal(validRuleBody({...weekly,amount:1.5}),false);
  assert.equal(validRuleBody(weekly),true);
});