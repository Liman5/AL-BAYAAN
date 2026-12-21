// Run separately with: node tests/attendance-inbox.pgtest.mjs
// Requires @electric-sql/pglite in the local test environment.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_IMPORT || '@electric-sql/pglite');
const db = new PGlite();
const migration = await readFile(new URL('../prisma/sql/45-attendance-inbox.sql', import.meta.url), 'utf8');
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE schools(id text primary key);
    CREATE TABLE users(id text primary key,status text,first_name text);
    CREATE TABLE parents(id text primary key,user_id text);
    CREATE TABLE students(id text primary key,user_id text,parent_id text,status text,school_id text);
    CREATE TABLE teacher_profiles(user_id text primary key,status text,school_id text,staff_role text);
    CREATE TABLE scanner_settings(school_id text primary key,notify_parents boolean);
    CREATE TABLE terminal_attendance_events(id text primary key,status text,local_date date,
      scanned_at timestamptz, session text, person_type text, source text, staff_user_id text,
      school_id text,student_id text, UNIQUE(student_id,local_date,session), UNIQUE(staff_user_id,local_date,session));
    CREATE TABLE parent_notifications(id text primary key,event_id text,student_id text,parent_id text,
      channel text,status text,provider text,payload jsonb,created_at timestamptz DEFAULT now(), UNIQUE(event_id,parent_id,channel));
    INSERT INTO schools VALUES ('school'),('other');
    INSERT INTO users VALUES ('s','active','Élève 1'),('p','active','Parent 1'),('p2','active','Parent 2'),
      ('s2','active','Élève 2'),('t','active','Directeur'),('a','active','Secrétaire');
    INSERT INTO parents VALUES ('parent','p'),('parent2','p2');
    INSERT INTO students VALUES ('child','s','parent','active','school'),('child2','s2','parent','active','other');
    INSERT INTO teacher_profiles VALUES ('t','active','school','headmaster'),('a','active','school','secretary');
    INSERT INTO scanner_settings VALUES ('school',true),('other',true);
    INSERT INTO terminal_attendance_events VALUES ('old','present','2026-12-20','2026-12-20 07:15Z','morning','student','qr',NULL,'school','child');
  `);
  await db.exec(migration);
  await db.exec(migration);
  const inbox = async (id,role) => (await db.query('SELECT * FROM read_attendance_inbox($1,$2)', [id,role])).rows;
  const scan = (id,status,session,role,subject,school='school',source='qr') => db.query(
    "INSERT INTO terminal_attendance_events VALUES ($1,$2,'2026-12-21','2026-12-21 08:00Z',$3,$4,$5,$6,$7,$8)",
    [id,status,session,role,source,role==='staff'?subject:null,school,role==='student'?subject:null]);
  assert.equal((await inbox('s','student')).length,0,'migration never backfills old pointages');
  await scan('unverified','present','morning','student','child');
  assert.equal((await inbox('s','student'))[0].status,'present');
  assert.equal((await inbox('p','parent')).length,0,'legacy association is insufficient');
  await db.exec("INSERT INTO attendance_verified_parent_links(student_id,parent_id,school_id) VALUES ('child','parent','school')");
  await scan('confirmed','late','afternoon','student','child');
  await assert.rejects(scan('duplicate','late','afternoon','student','child'));
  await scan('wrong-school','present','evening','student','child2');
  await scan('teacher','present','morning','staff','t');
  await scan('not-teaching','present','morning','staff','a');
  await scan('non-qr','present','evening','staff','t','school','manual');
  assert.equal((await inbox('t','teacher')).length,1);
  assert.equal((await inbox('a','teacher')).length,0);
  assert.equal((await inbox('t','parent')).length,0);
  assert.equal((await inbox('p2','parent')).length,0);
  assert.equal((await inbox('s2','student')).length,0);
  assert.deepEqual((await inbox('p','parent')).map(({event_id,status,first_name})=>[event_id,status,first_name]),[['confirmed','late','Élève 1']]);
  assert.deepEqual((await inbox('s','student')).map(({event_id,first_name})=>[event_id,first_name]),[['unverified',null],['confirmed',null]]);
  const parents = await db.query('SELECT channel,status,provider FROM parent_notifications');
  assert.deepEqual(parents.rows,[{ channel:'inapp',status:'pending',provider:'none' }]);
  await db.exec("UPDATE scanner_settings SET notify_parents=false WHERE school_id='school'");
  await scan('opted-out','present','evening','student','child');
  assert.equal((await inbox('s','student')).length,3);
  assert.equal((await inbox('p','parent')).length,0);
  await db.exec("UPDATE scanner_settings SET notify_parents=true WHERE school_id='school'; UPDATE students SET parent_id='parent2' WHERE id='child'");
  assert.equal((await inbox('p','parent')).length,0);
  assert.equal((await inbox('p2','parent')).length,0);
  await db.exec('SET ROLE authenticated');
  await assert.rejects(db.query("SELECT * FROM read_attendance_inbox('s','student')"),/permission denied/);
  await assert.rejects(db.query("SELECT * FROM attendance_inbox"),/permission denied/);
  await db.exec('RESET ROLE; SET ROLE service_role');
  assert.equal((await inbox('s','student')).length,3);
  console.log('Attendance inbox: QR present/late, replay, pre-migration, same-school, staff role, own accounts, verified parents, unlink/opt-out, privacy grants PASS');
} finally {
  await db.close();
}
