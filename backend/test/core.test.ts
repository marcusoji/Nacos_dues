import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fee, grossUp } from '../src/fees';
import { nextStatus } from '../src/approvals';
import { base32, codeAt, matchStep } from '../src/totp';
import { SESSION_FOR_DATE } from '../src/accounting';
import { sentenceCase } from '../src/text';
import { APPROVE_TELLER, AUTO_CARRY_DEPARTMENTS, AUTO_CARRY_DUES, AUTO_CARRY_LEVELS, CARRY_FORWARD_CANDIDATES, CARRY_FORWARD_DEPARTMENTS, CARRY_FORWARD_DUE, CARRY_FORWARD_LEVELS, CORRECT_TO_400_PLUS, DELETE_MISTAKEN_CURRENT_DUES, GRADUATE_TO_EXT, MAINTENANCE_FEE, MAKE_CURRENT, MISTAKEN_CURRENT_DUES, PREVIOUS_SESSION, REVERT_EXTENSION, SET_LEVEL_400_PLUS, SET_LEVEL_CURRENT, SYNC } from '../src/sql';

const rate = { bps: 150, flat: 10000, waiveBelow: 250000, cap: 200000 };
assert.equal(grossUp(310000, rate), 324874);
assert.equal(sentenceCase('2023/2024 NACOS SESSION DUE'), '2023/2024 NACOS session due');
assert.equal(sentenceCase('  final   year project levy '), 'Final year project levy');
for (const net of [10000, 246250, 246251, 310000, 50000000]) { const t = grossUp(net, rate); assert.ok(t - fee(t, rate) >= net); assert.ok(t - 1 - fee(t - 1, rate) < net); }

const db = new DatabaseSync(':memory:');
for (const f of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${f}`, 'utf8'));
db.exec("INSERT INTO academic_sessions(id,label) VALUES(1,'2025/2026'),(2,'2026/2027')");
for (const [i, level] of [[1, '100'], [2, '400']] as const) db.exec(`INSERT INTO users(id,role,full_name,email,level,department_id,password_hash) VALUES(${i},'STUDENT','S','s${i}@x.ng','${level}',1,'x')`);
const current = (id: number) => { for (const q of MAKE_CURRENT) db.prepare(q).run(id); db.exec(SYNC); };
const level = (id: number) => (db.prepare('SELECT level FROM users WHERE id=?').get(id) as any).level;
current(1); assert.equal(level(1), '100');
db.exec("INSERT INTO payout_accounts VALUES(1,'a','058','0123456789','n','ACCT',NULL,'ACTIVE',1,NULL,NULL)");
const due = (id: number, s: number) => db.exec(`INSERT INTO dues(id,name,amount_kobo,session_id,account_id,status,proposed_by) VALUES(${id},'D',300000,${s},1,'ACTIVE',1)`);
due(1, 1); db.exec(SYNC); db.exec(SYNC);
due(2, 2); current(2); current(2);
assert.equal(level(1), '200'); assert.equal(level(2), '400');
const owed = (u: number) => db.prepare('SELECT due_id FROM obligations WHERE user_id=? ORDER BY due_id').all(u).map((r: any) => r.due_id);
assert.deepEqual(owed(1), [1, 2]); assert.deepEqual(owed(2), [1]);
assert.ok((db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='users_email_nocase'").get()));
assert.ok((db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='users_matric_nocase'").get()));
console.log('ALL TESTS PASSED');

// Teller approval pays once, even if run twice.
const ob = (db.prepare('SELECT id FROM obligations WHERE user_id=1 AND due_id=1').get() as any).id;
db.exec(`INSERT INTO teller_requests(id,obligation_id,bank,teller_number,paid_on,amount_kobo,photo_key) VALUES(1,${ob},'B','T1','2025-10-01',300000,'k')`);
for (const n of [1, 2]) { db.prepare(APPROVE_TELLER[0]).run(1, `R${n}`); db.prepare(APPROVE_TELLER[1]).run(1, `R${n}`, 1, `C${n}`); db.prepare(APPROVE_TELLER[2]).run(1, `R${n}`, 1); }
assert.equal((db.prepare('SELECT COUNT(*) n FROM receipts').get() as any).n, 1);
assert.equal((db.prepare("SELECT COUNT(*) n FROM payments WHERE status='SUCCESSFUL'").get() as any).n, 1);
assert.deepEqual({ ...(db.prepare("SELECT accounting_date,teller_request_id FROM payments WHERE status='SUCCESSFUL'").get() as object) }, { accounting_date: '2025-10-01', teller_request_id: 1 });
console.log('TELLER TEST PASSED');

// Accounting session follows the date the money was paid, not the due session.
const accounting = new DatabaseSync(':memory:');
accounting.exec("CREATE TABLE academic_sessions(id INTEGER PRIMARY KEY, label TEXT, is_current INTEGER, promoted_at TEXT)");
accounting.exec("INSERT INTO academic_sessions VALUES(1,'2024/2025',0,'2024-10-07'),(2,'2025/2026',0,'2025-10-06'),(3,'2026/2027',1,'2026-09-14')");
const sessionAt = (day: string) => (accounting.prepare(SESSION_FOR_DATE).get(day) as any)?.id ?? null;
assert.equal(sessionAt('2024-10-06'), null);
assert.equal(sessionAt('2024-10-07'), 1);
assert.equal(sessionAt('2025-10-05'), 1);
assert.equal(sessionAt('2025-10-06'), 2);
assert.equal(sessionAt('2026-09-13'), 2);
assert.equal(sessionAt('2026-09-14'), 3);
assert.equal(sessionAt('2026-12-29'), 3);
console.log('ACCOUNTING SESSION TEST PASSED');

// Every fixed SQL statement in src must match the schema.
let checked = 0;
for (const f of readdirSync('src')) for (const m of readFileSync(`src/${f}`, 'utf8').matchAll(/(["'`])((?:SELECT|INSERT|UPDATE|DELETE)\b(?:\\.|(?!\1)[\s\S])*)\1/g)) {
  if (m[2].includes('${')) continue;
  try { db.prepare(m[2]); checked++; } catch (e) { throw new Error(`${f}: ${(e as Error).message}\n${m[2]}`); }
}
assert.ok(checked > 40);
console.log(`SQL CHECK PASSED (${checked} statements)`);

db.exec("INSERT OR REPLACE INTO settings(key,value) VALUES('maintenance_fee_kobo','15000')");
assert.equal((db.prepare(MAINTENANCE_FEE).get() as any).value, '15000');
console.log('MAINTENANCE FEE TEST PASSED');

const secret = Buffer.from('12345678901234567890').toString('hex');
assert.equal(codeAt(secret, 1), '287082');
assert.equal(matchStep(secret, '287082', 0, 59000), 1);
assert.equal(matchStep(secret, '287082', 1, 59000), null);
assert.equal(base32(secret), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
console.log('TWO FACTOR TEST PASSED');

// Report filters work alone and in every combination, on both report queries.
const manage = readFileSync('src/manage.ts', 'utf8');
const query = (name: string) => manage.split(`manage.get('/reports/${name}'`)[1].split('prepare(`')[1].split('`)')[0];
const u1 = db.prepare('SELECT level,department_id FROM users WHERE id=1').get() as any;
const due1 = db.prepare('SELECT d.name,s.label FROM obligations o JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id WHERE o.user_id=1 LIMIT 1').get() as any;
for (let mask = 0; mask < 16; mask++) {
  const [session, level, dept, due] = [due1.label, u1.level, String(u1.department_id), due1.name].map((v, i) => (mask & (1 << i) ? v : ''));
  assert.ok(db.prepare(query('summary')).all('', session, level, dept, due).length, `summary ${mask}`);
  assert.ok(db.prepare(query('students')).all('', level, '%%', dept, due, session).length, `students ${mask}`);
}
assert.equal(db.prepare(query('students')).all('', '', '%%', '', '', '1999/2000').length, 0);
console.log('FILTER TEST PASSED (16 combinations)');

const tr = { id: 1, role: 'TREASURER', department_id: 1 }, fs = { id: 2, role: 'FIN_SECRETARY', department_id: null };
const dp = { id: 3, role: 'DEPT_PRESIDENT', department_id: 1 }, fp = { id: 4, role: 'FACULTY_PRESIDENT', department_id: null };
const dep = { department_id: 1, proposed_by: 1 }, wide = { department_id: null, proposed_by: 1 };
const trOther = { id: 10, role: 'TREASURER', department_id: 1 };
assert.equal(nextStatus('PENDING_OFFICER', tr, dep, true), null); // own request
assert.equal(nextStatus('PENDING_OFFICER', trOther, dep, true), 'PENDING_DEPT');
assert.equal(nextStatus('PENDING_OFFICER', fs, dep, true), null); // faculty officer handles faculty dues only
assert.equal(nextStatus('PENDING_OFFICER', trOther, wide, true), null); // departmental officer handles departmental dues only
assert.equal(nextStatus('PENDING_OFFICER', { ...trOther, department_ids: [] }, dep, true), 'PENDING_DEPT'); // legacy department_id still counts
assert.equal(nextStatus('PENDING_OFFICER', { ...fs, department_ids: [] }, wide, true), 'PENDING_FACULTY');
assert.equal(nextStatus('PENDING_DEPT', fp, dep, true), null); // no skipping
assert.equal(nextStatus('PENDING_DEPT', dp, dep, true), 'PENDING_FACULTY');
assert.equal(nextStatus('PENDING_FACULTY', fp, dep, true), 'ACTIVE');
assert.equal(nextStatus('PENDING_FACULTY', fp, dep, false), 'REJECTED');
// A merged due for two departments: either department's president can approve it, then faculty.
const merged = { department_id: null, department_ids: [1, 2], proposed_by: 5 };
const trMerged = { id: 5, role: 'TREASURER', department_id: 1, department_ids: [1, 2] };
const fsMerged = { id: 6, role: 'FIN_SECRETARY', department_id: 2, department_ids: [2] };
const dpMerged = { id: 7, role: 'DEPT_PRESIDENT', department_id: 2, department_ids: [2] };
const dpOther = { id: 8, role: 'DEPT_PRESIDENT', department_id: 3, department_ids: [3] };
assert.equal(nextStatus('PENDING_OFFICER', trMerged, merged, true), null); // own request
assert.equal(nextStatus('PENDING_OFFICER', fsMerged, merged, true), 'PENDING_DEPT');
assert.equal(nextStatus('PENDING_DEPT', dpMerged, merged, true), 'PENDING_FACULTY');
assert.equal(nextStatus('PENDING_DEPT', dpOther, merged, true), null);
assert.equal(nextStatus('PENDING_FACULTY', fp, merged, true), 'ACTIVE');
console.log('APPROVAL TEST PASSED');

// A merged due is visible to each department in it, and hidden from others.
db.exec("INSERT INTO dues(id,name,amount_kobo,session_id,account_id,status,proposed_by,department_id) VALUES(99,'Merged',300000,1,1,'PENDING_FACULTY',1,NULL)");
db.exec('INSERT INTO due_departments(due_id,department_id) VALUES(99,1),(99,2)');
const duesQuery = manage.split("manage.get('/dues'")[1].split('prepare(`')[1].split('`)')[0];
const mergedRows = (depts: string) => (db.prepare(duesQuery).all(depts, 1) as any[]).map((r) => r.id);
assert.ok(mergedRows('1').includes(99)); assert.ok(mergedRows('2').includes(99)); assert.ok(!mergedRows('3').includes(99));
assert.ok(!mergedRows('').includes(99)); // faculty officer sees faculty dues only
assert.ok(mergedRows('').includes(1)); // a faculty due stays with the faculty officer
assert.ok(!mergedRows('1').includes(1)); // a departmental officer does not see the faculty due
assert.deepEqual((db.prepare(duesQuery).all('1,2', 1) as any[]).find((r) => r.id === 99).department_ids.split(',').sort(), ['1', '2']);
const broadRows = (db.prepare(duesQuery).all('', 0) as any[]).map((r) => r.id);
assert.ok(broadRows.includes(1) && broadRows.includes(99)); // super admin keeps the full view
db.exec('DELETE FROM due_departments WHERE due_id=99'); db.exec('DELETE FROM dues WHERE id=99');
console.log('MULTI-DEPARTMENT SCOPE TEST PASSED');

// A second success on the same due is refused by the database.
assert.throws(() => db.exec(`INSERT INTO payments(reference,obligation_id,method,account_id,due_kobo,maintenance_kobo,fee_kobo,status) VALUES('again',${ob},'PAYSTACK',1,1,0,0,'SUCCESSFUL')`), /UNIQUE/);
// Arrears: the older-unpaid check in checkout finds it until it is paid.
const arrears = readFileSync('src/pay.ts', 'utf8').split('const older = await db.prepare(`')[1].split('`)')[0];
assert.equal(db.prepare(arrears).get(1, '2026/2027'), undefined); // 2025/2026 was paid by teller above
assert.ok(db.prepare(arrears).get(2, '2026/2027')); // still owes 2025/2026
console.log('DOUBLE PAY AND ARREARS TESTS PASSED');

// Draft rules: a requested old due never blocks; teller payments carry no fees.
db.exec('UPDATE obligations SET requested=1 WHERE user_id=2');
assert.equal(db.prepare(arrears).get(2, '2026/2027'), undefined);
assert.deepEqual({ ...(db.prepare("SELECT SUM(maintenance_kobo) m, SUM(fee_kobo) f FROM payments WHERE method='TELLER'").get() as object) }, { m: 0, f: 0 });
console.log('DRAFT RULES TEST PASSED');

// A departmental officer or president cannot decide another department's item.
const other = { department_id: 2, proposed_by: 9 };
assert.equal(nextStatus('PENDING_OFFICER', tr, other, true), null);
assert.equal(nextStatus('PENDING_DEPT', dp, other, true), null);
// Tellers are hidden from officers of other departments.
const list = readFileSync('src/tellers.ts', 'utf8').split('const LIST = `')[1].split('`')[0];
assert.equal(db.prepare(list).all('TREASURER', 99, '2').length, 0);
assert.ok(db.prepare(list).all('TREASURER', 99, '1').length);
console.log('SCOPE TEST PASSED');

// Only a 400 student from an earlier session becomes EXT.
assert.equal((db.prepare(GRADUATE_TO_EXT).run(1) as any).changes, 0);
assert.equal((db.prepare(GRADUATE_TO_EXT).run(2) as any).changes, 1);
assert.equal(level(2), 'EXT');
assert.equal((db.prepare(GRADUATE_TO_EXT).run(2) as any).changes, 0);
console.log('GRADUATE EXTENSION TEST PASSED');

// A 400++ registration starts on the previous session, so it owes no current dues until it becomes EXT.
db.exec("INSERT INTO users(id,role,full_name,email,level,department_id,password_hash,level_session_id) VALUES(3,'STUDENT','G','g@x.ng','400',1,'x',1)");
db.exec(SYNC);
assert.equal((db.prepare('SELECT COUNT(*) n FROM obligations WHERE user_id=3').get() as any).n, 0);
assert.equal((db.prepare(GRADUATE_TO_EXT).run(3) as any).changes, 1);
db.exec(SYNC);
assert.ok(db.prepare('SELECT 1 FROM obligations WHERE user_id=3 AND due_id=2').get());
console.log('400++ REGISTRATION TEST PASSED');

// A mistaken current-session 400 can be corrected to 400++ and loses only the dues that registration created.
db.exec("INSERT INTO users(id,role,full_name,email,level,department_id,password_hash,level_session_id) VALUES(4,'STUDENT','M','m@x.ng','400',1,'x',2)");
db.exec(SYNC);
assert.ok(db.prepare('SELECT 1 FROM obligations WHERE user_id=4 AND due_id=2').get());
assert.equal((db.prepare(PREVIOUS_SESSION).get() as any).id, 1);
assert.equal((db.prepare(MISTAKEN_CURRENT_DUES).all(4) as any[]).length, 1);
assert.equal((db.prepare(CORRECT_TO_400_PLUS).run(4) as any).changes, 1);
assert.equal((db.prepare(DELETE_MISTAKEN_CURRENT_DUES).run(4) as any).changes, 1);
assert.equal(level(4), '400');
assert.equal((db.prepare('SELECT level_session_id FROM users WHERE id=4').get() as any).level_session_id, 1);
assert.equal((db.prepare('SELECT COUNT(*) n FROM obligations WHERE user_id=4').get() as any).n, 0);
assert.equal((db.prepare(GRADUATE_TO_EXT).run(4) as any).changes, 1);
console.log('400++ CORRECTION TEST PASSED');

// A teller on a current-session due blocks the cleanup.
db.exec("INSERT INTO users(id,role,full_name,email,level,department_id,password_hash,level_session_id) VALUES(5,'STUDENT','N','n@x.ng','400',1,'x',2)");
db.exec(SYNC);
const ob5 = (db.prepare('SELECT id FROM obligations WHERE user_id=5 AND due_id=2').get() as any).id;
db.exec(`INSERT INTO teller_requests(id,obligation_id,bank,teller_number,paid_on,amount_kobo,photo_key) VALUES(2,${ob5},'B','T2','2026-10-01',300000,'k')`);
const stuck = db.prepare(MISTAKEN_CURRENT_DUES).get(5) as any;
assert.equal(stuck.has_payment, 0); assert.equal(stuck.has_teller, 1);
assert.equal((db.prepare(DELETE_MISTAKEN_CURRENT_DUES).run(5) as any).changes, 0);
assert.ok(db.prepare('SELECT 1 FROM obligations WHERE user_id=5 AND due_id=2').get());
console.log('400++ CORRECTION SAFETY TEST PASSED');

// A full profile edit can move any student to 400++ and back to the current session.
db.exec("INSERT INTO users(id,role,full_name,email,level,department_id,password_hash,level_session_id) VALUES(6,'STUDENT','P','p@x.ng','100',1,'x',2)");
db.exec(SYNC);
assert.ok(db.prepare('SELECT 1 FROM obligations WHERE user_id=6 AND due_id=2').get());
assert.equal((db.prepare(SET_LEVEL_400_PLUS).run(6) as any).changes, 1);
assert.equal((db.prepare(DELETE_MISTAKEN_CURRENT_DUES).run(6) as any).changes, 1);
assert.equal(level(6), '400');
assert.equal((db.prepare('SELECT level_session_id FROM users WHERE id=6').get() as any).level_session_id, 1);
assert.equal((db.prepare('SELECT COUNT(*) n FROM obligations WHERE user_id=6').get() as any).n, 0);
assert.equal((db.prepare(SET_LEVEL_CURRENT).run('400', 6) as any).changes, 1);
db.exec(SYNC);
assert.ok(db.prepare('SELECT 1 FROM obligations WHERE user_id=6 AND due_id=2').get());
console.log('PROFILE LEVEL CHANGE TEST PASSED');

// Active dues from the previous session can be copied into the new session once, keeping scope and levels.
db.exec("INSERT INTO academic_sessions(id,label) VALUES(3,'2027/2028')");
db.exec("INSERT INTO dues(id,name,amount_kobo,session_id,account_id,status,proposed_by,department_id) VALUES(200,'Carry me',500000,2,1,'ACTIVE',1,NULL)");
db.exec('INSERT INTO due_departments(due_id,department_id) VALUES(200,1),(200,2)');
db.exec("INSERT INTO due_levels(due_id,level) VALUES(200,'100'),(200,'200')");
const candidates = db.prepare(CARRY_FORWARD_CANDIDATES).all(2, 3, '', 0) as any[];
const carryMe = candidates.find((d) => d.id === 200);
assert.ok(carryMe); assert.equal(carryMe.department_ids, '1,2'); assert.ok(carryMe.department_names.includes('Computer Science')); assert.ok(carryMe.levels.includes('200'));
assert.ok((db.prepare(CARRY_FORWARD_CANDIDATES).all(2, 3, '2', 1) as any[]).find((d) => d.id === 200));
assert.ok(!(db.prepare(CARRY_FORWARD_CANDIDATES).all(2, 3, '3', 1) as any[]).find((d) => d.id === 200));
assert.ok(!(db.prepare(CARRY_FORWARD_CANDIDATES).all(2, 3, '', 1) as any[]).find((d) => d.id === 200));
const carry = (dueId: number) => {
  const inserted = (db.prepare(CARRY_FORWARD_DUE).run(3, 1, dueId, 2, 3) as any).changes;
  db.prepare(CARRY_FORWARD_DEPARTMENTS).run(3, dueId, 2);
  db.prepare(CARRY_FORWARD_LEVELS).run(3, dueId, 2);
  return inserted;
};
assert.equal(carry(200), 1);
const carriedDue = db.prepare('SELECT id,status,deadline,amount_kobo,proposed_by,department_id FROM dues WHERE session_id=3 AND replaces_due_id=200').get() as any;
assert.equal(carriedDue.status, 'PENDING_OFFICER'); assert.equal(carriedDue.deadline, null);
assert.equal(carriedDue.amount_kobo, 500000); assert.equal(carriedDue.proposed_by, 1); assert.equal(carriedDue.department_id, null);
assert.deepEqual((db.prepare('SELECT department_id FROM due_departments WHERE due_id=? ORDER BY department_id').all(carriedDue.id) as any[]).map((r) => r.department_id), [1, 2]);
assert.deepEqual((db.prepare('SELECT level FROM due_levels WHERE due_id=? ORDER BY level').all(carriedDue.id) as any[]).map((r) => r.level), ['100', '200']);
assert.equal(carry(200), 0);
assert.equal((db.prepare('SELECT COUNT(*) n FROM dues WHERE session_id=3 AND replaces_due_id=200').get() as any).n, 1);
console.log('CARRY FORWARD TEST PASSED');

// A future session receives every eligible due in one automatic step, still pending.
db.exec("INSERT INTO academic_sessions(id,label) VALUES(4,'2028/2029')");
assert.ok((db.prepare(AUTO_CARRY_DUES).run(4, 1, 2) as any).changes > 0);
db.prepare(AUTO_CARRY_DEPARTMENTS).run(4, 2);
db.prepare(AUTO_CARRY_LEVELS).run(4, 2);
const autoDue = db.prepare('SELECT id,status FROM dues WHERE session_id=4 AND replaces_due_id=200').get() as any;
assert.equal(autoDue.status, 'PENDING_OFFICER');
assert.deepEqual((db.prepare('SELECT department_id FROM due_departments WHERE due_id=? ORDER BY department_id').all(autoDue.id) as any[]).map((r) => r.department_id), [1, 2]);
assert.deepEqual((db.prepare('SELECT level FROM due_levels WHERE due_id=? ORDER BY level').all(autoDue.id) as any[]).map((r) => r.level), ['100', '200']);
assert.equal((db.prepare(AUTO_CARRY_DUES).run(4, 1, 2) as any).changes, 0);
console.log('AUTO CARRY FORWARD TEST PASSED');


// An extension student returns to 400++ only after every current-session due is paid.
db.exec("INSERT INTO users(id,role,full_name,email,level,department_id,password_hash,level_session_id) VALUES(7,'STUDENT','E','e@x.ng','400',1,'x',1)");
db.exec("INSERT INTO dues(id,name,amount_kobo,session_id,account_id,status,proposed_by) VALUES(300,'Current extra',100000,2,1,'ACTIVE',1)");
assert.equal((db.prepare(GRADUATE_TO_EXT).run(7) as any).changes, 1);
db.exec(SYNC);
const currentOwed = db.prepare("SELECT o.id FROM obligations o JOIN dues d ON d.id=o.due_id WHERE o.user_id=7 AND d.session_id=2").all() as any[];
assert.ok(currentOwed.length >= 2);
db.exec(`INSERT INTO payments(reference,obligation_id,method,account_id,due_kobo,maintenance_kobo,fee_kobo,status) VALUES('ext1',${currentOwed[0].id},'PAYSTACK',1,1,0,0,'SUCCESSFUL')`);
assert.equal((db.prepare(REVERT_EXTENSION).run(7) as any).changes, 0);
assert.equal(level(7), 'EXT');
db.exec(`INSERT INTO payments(reference,obligation_id,method,account_id,due_kobo,maintenance_kobo,fee_kobo,status) VALUES('ext2',${currentOwed[1].id},'PAYSTACK',1,1,0,0,'SUCCESSFUL')`);
assert.equal((db.prepare(REVERT_EXTENSION).run(7) as any).changes, 1);
assert.equal(level(7), '400');
assert.equal((db.prepare('SELECT level_session_id FROM users WHERE id=7').get() as any).level_session_id, 1);
console.log('EXTENSION REVERSION TEST PASSED');

// A deactivated student is not promoted when a new session is made current.
db.exec("INSERT INTO academic_sessions(id,label) VALUES(5,'2029/2030')");
db.exec("INSERT INTO users(id,role,full_name,email,level,department_id,password_hash,level_session_id,active) VALUES(8,'STUDENT','D','d@x.ng','200',1,'x',1,0)");
current(5);
assert.equal(level(8), '200');
assert.equal((db.prepare('SELECT level_session_id FROM users WHERE id=8').get() as any).level_session_id, 1);
assert.equal(level(1), '300');
console.log('DEFERRED LEVEL TEST PASSED');

// The teller approval batch also returns an extension student to 400++.
db.exec("INSERT INTO dues(id,name,amount_kobo,session_id,account_id,status,proposed_by) VALUES(400,'Teller current',100000,5,1,'ACTIVE',1)");
db.exec("INSERT INTO users(id,role,full_name,email,level,department_id,password_hash,level_session_id) VALUES(9,'STUDENT','T','t@x.ng','EXT',1,'x',5)");
db.exec("INSERT INTO obligations(user_id,due_id,level) VALUES(9,400,'EXT')");
db.exec("INSERT INTO teller_requests(id,obligation_id,bank,teller_number,paid_on,amount_kobo,photo_key) VALUES(99,(SELECT id FROM obligations WHERE user_id=9 AND due_id=400),'B','T99','2026-01-01',100000,'k')");
db.prepare(APPROVE_TELLER[0]).run(99, 'R3');
db.prepare(APPROVE_TELLER[3]).run(99);
assert.equal(level(9), '400');
assert.equal((db.prepare('SELECT level_session_id FROM users WHERE id=9').get() as any).level_session_id, 4);
console.log('TELLER EXTENSION REVERSION TEST PASSED');
