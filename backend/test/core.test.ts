import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fee, grossUp } from '../src/fees';
import { nextStatus } from '../src/approvals';
import { base32, codeAt, matchStep } from '../src/totp';
import { APPROVE_TELLER, GRADUATE_TO_EXT, MAKE_CURRENT, SYNC } from '../src/sql';

const rate = { bps: 150, flat: 10000, waiveBelow: 250000, cap: 200000 };
assert.equal(grossUp(310000, rate), 324874);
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
console.log('ALL TESTS PASSED');

// Teller approval pays once, even if run twice.
const ob = (db.prepare('SELECT id FROM obligations WHERE user_id=1 AND due_id=1').get() as any).id;
db.exec(`INSERT INTO teller_requests(id,obligation_id,bank,teller_number,paid_on,amount_kobo,photo_key) VALUES(1,${ob},'B','T1','2025-10-01',300000,'k')`);
for (const n of [1, 2]) { db.prepare(APPROVE_TELLER[0]).run(1, `R${n}`); db.prepare(APPROVE_TELLER[1]).run(1, `R${n}`, 1, `C${n}`); db.prepare(APPROVE_TELLER[2]).run(1, `R${n}`, 1); }
assert.equal((db.prepare('SELECT COUNT(*) n FROM receipts').get() as any).n, 1);
assert.equal((db.prepare("SELECT COUNT(*) n FROM payments WHERE status='SUCCESSFUL'").get() as any).n, 1);
console.log('TELLER TEST PASSED');

// Every fixed SQL statement in src must match the schema.
let checked = 0;
for (const f of readdirSync('src')) for (const m of readFileSync(`src/${f}`, 'utf8').matchAll(/(["'`])((?:SELECT|INSERT|UPDATE|DELETE)\b(?:\\.|(?!\1)[\s\S])*)\1/g)) {
  if (m[2].includes('${')) continue;
  try { db.prepare(m[2]); checked++; } catch (e) { throw new Error(`${f}: ${(e as Error).message}\n${m[2]}`); }
}
assert.ok(checked > 40);
console.log(`SQL CHECK PASSED (${checked} statements)`);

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
  assert.ok(db.prepare(query('summary')).all(null, session, level, dept, due).length, `summary ${mask}`);
  assert.ok(db.prepare(query('students')).all(null, level, '%%', dept, due, session).length, `students ${mask}`);
}
assert.equal(db.prepare(query('students')).all(null, '', '%%', '', '', '1999/2000').length, 0);
console.log('FILTER TEST PASSED (16 combinations)');

const tr = { id: 1, role: 'TREASURER', department_id: 1 }, fs = { id: 2, role: 'FIN_SECRETARY', department_id: null };
const dp = { id: 3, role: 'DEPT_PRESIDENT', department_id: 1 }, fp = { id: 4, role: 'FACULTY_PRESIDENT', department_id: null };
const dep = { department_id: 1, proposed_by: 1 }, wide = { department_id: null, proposed_by: 1 };
assert.equal(nextStatus('PENDING_OFFICER', tr, dep, true), null); // own request
assert.equal(nextStatus('PENDING_OFFICER', fs, dep, true), 'PENDING_DEPT');
assert.equal(nextStatus('PENDING_OFFICER', fs, wide, true), 'PENDING_FACULTY');
assert.equal(nextStatus('PENDING_DEPT', fp, dep, true), null); // no skipping
assert.equal(nextStatus('PENDING_DEPT', dp, dep, true), 'PENDING_FACULTY');
assert.equal(nextStatus('PENDING_FACULTY', fp, dep, true), 'ACTIVE');
assert.equal(nextStatus('PENDING_FACULTY', fp, dep, false), 'REJECTED');
console.log('APPROVAL TEST PASSED');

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
assert.equal(db.prepare(list).all('TREASURER', 99, 2).length, 0);
assert.ok(db.prepare(list).all('TREASURER', 99, 1).length);
console.log('SCOPE TEST PASSED');

// Legacy receipts are not part of current-session collections.
const summaryQuery = query('summary');
const collected = () => Number((db.prepare(summaryQuery).all(null, '', '', '', '') as any[]).reduce((n, r) => n + Number(r.collected), 0));
const beforeLegacy = collected();
db.exec("INSERT INTO dues(id,name,amount_kobo,session_id,account_id,status,proposed_by,legacy) VALUES(3,'Legacy receipt',250000,2,1,'INACTIVE',1,1)");
db.exec("INSERT INTO obligations(user_id,due_id,level,requested) VALUES(1,3,'400',1)");
const legacyOb = (db.prepare('SELECT id FROM obligations WHERE user_id=1 AND due_id=3').get() as any).id;
db.exec(`INSERT INTO payments(reference,obligation_id,method,account_id,due_kobo,maintenance_kobo,fee_kobo,status,legacy,legacy_session) VALUES('legacy1',${legacyOb},'TELLER',1,250000,0,0,'SUCCESSFUL',1,'2024/2025')`);
assert.equal(collected(), beforeLegacy);
console.log('LEGACY COLLECTION TEST PASSED');

// Only a 400 student from an earlier session becomes EXT.
assert.equal((db.prepare(GRADUATE_TO_EXT).run(1) as any).changes, 0);
assert.equal((db.prepare(GRADUATE_TO_EXT).run(2) as any).changes, 1);
assert.equal(level(2), 'EXT');
assert.equal((db.prepare(GRADUATE_TO_EXT).run(2) as any).changes, 0);
console.log('GRADUATE EXTENSION TEST PASSED');
