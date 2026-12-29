// Usage: node scripts/seed-demo.mjs > demo.sql && npx wrangler d1 execute DB --env dev --local --file demo.sql
// Builds a large, deterministic demo dataset across every academic session.
// Wipes app data (not settings/departments) first, so it can be re-run safely.
import { randomBytes, scryptSync } from 'node:crypto';

const out = [];
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
const hash = (pass) => { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(pass, salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex')}`; };
const STAFF_PASS = hash('NacosDemo2027!');
const STUDENT_PASS = hash('StudentDemo2027!');

let seed = 20261228;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const chance = (p) => rnd() < p;
const between = (n) => Math.floor(rnd() * (n + 1));

const DEPARTMENTS = [
  { id: 1, name: 'Computer Science', code: 'CSC' },
  { id: 2, name: 'Software Engineering', code: 'SWE' },
  { id: 3, name: 'Cybersecurity', code: 'CYB' },
  { id: 4, name: 'Data Science', code: 'DSC' },
  { id: 5, name: 'Information Technology', code: 'IFT' },
  { id: 6, name: 'Information Systems', code: 'IFS' },
];
const LEVELS = ['100', '200', '300', '400', 'EXT'];
const SESSIONS = [
  { id: 1, label: '2022/2023', year: 2022, start: '2022-10-03', end: '2023-08-31', current: 0 },
  { id: 2, label: '2023/2024', year: 2023, start: '2023-10-02', end: '2024-08-31', current: 0 },
  { id: 3, label: '2024/2025', year: 2024, start: '2024-10-07', end: '2025-08-31', current: 0 },
  { id: 4, label: '2025/2026', year: 2025, start: '2025-10-06', end: '2026-08-31', current: 0 },
  { id: 5, label: '2026/2027', year: 2026, start: '2026-09-14', end: '2026-12-20', current: 1 },
];
const CURRENT = SESSIONS.length - 1;
const BANKS = ['GTBank', 'Access Bank', 'Zenith Bank', 'UBA', 'First Bank', 'Sterling Bank', 'Wema Bank', 'Polaris Bank'];
const firstNames = ['Chinedu', 'Ifeanyi', 'Ngozi', 'Tobiloba', 'Aisha', 'Emeka', 'Blessing', 'Oluwaseun', 'Fatima', 'Kelechi', 'Amarachi', 'Tunde', 'Zainab', 'Ikenna', 'Chiamaka', 'Segun', 'Halima', 'Uche', 'Damilola', 'Nneka', 'Bola', 'Efe', 'Precious', 'Samuel', 'Grace', 'Victor', 'Esther', 'Kingsley', 'Mercy', 'Daniel', 'Rita', 'Peter', 'Joy', 'Michael', 'Peace', 'David', 'Gift', 'John', 'Faith', 'Emmanuel', 'Hope', 'Joshua', 'Glory', 'Collins', 'Winner', 'Kelvin', 'Divine', 'Stanley', 'Onyeka', 'Tega', 'Oghenekaro', 'Ese', 'Bridget', 'Clinton', 'Elohor', 'Festus', 'Gloria', 'Harrison', 'Ivie', 'Jerry', 'Kome', 'Lucky', 'Mabel', 'Nelson', 'Ovie', 'Praise', 'Roland', 'Sandra', 'Tare', 'Ufuoma', 'Vera', 'Wilson', 'Yinka', 'Zoe'];
const lastNames = ['Okafor', 'Adeyemi', 'Balogun', 'Eze', 'Ibrahim', 'Nwachukwu', 'Ogundipe', 'Okonkwo', 'Olawale', 'Onyekwere', 'Uzoma', 'Yusuf', 'Adebayo', 'Chukwu', 'Danjuma', 'Ebo', 'Fashola', 'Gbadamosi', 'Hassan', 'Ijeoma', 'Jideofor', 'Kalu', 'Lawal', 'Mohammed', 'Nnamdi', 'Obiora', 'Odili', 'Ogbonna', 'Okeke', 'Oladipo', 'Omojuwa', 'Onwuka', 'Oyelaran', 'Salami', 'Tijani', 'Umeh', 'Usman', 'Wale', 'Yakubu', 'Zubairu'];
const middleInitials = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];

const day = (start, end) => {
  const a = new Date(start + 'T09:00:00Z').getTime(), b = new Date(end + 'T18:00:00Z').getTime();
  return new Date(a + rnd() * (b - a)).toISOString().slice(0, 19).replace('T', ' ');
};

// ---------- wipe (audit logs are append-only, so they are written by id) ----------
out.push('DELETE FROM login_sessions;');
out.push('DELETE FROM reset_tokens;');
out.push('DELETE FROM receipts;');
out.push('DELETE FROM teller_requests;');
out.push('DELETE FROM payments;');
out.push('DELETE FROM obligations;');
out.push('DELETE FROM requests;');
out.push('DELETE FROM due_edits;');
out.push('DELETE FROM session_edits;');
out.push('DELETE FROM approvals;');
out.push('DELETE FROM due_departments;');
out.push('DELETE FROM due_levels;');
out.push('DELETE FROM dues;');
out.push('DELETE FROM payout_accounts;');
out.push('DELETE FROM security_events;');
out.push('DELETE FROM users;');
out.push('DELETE FROM academic_sessions;');

// ---------- sessions ----------
for (const s of SESSIONS) out.push(`INSERT INTO academic_sessions(id,label,is_current,promoted_at) VALUES(${s.id},${q(s.label)},${s.current},${q(s.start + ' 08:00:00')});`);
out.push("INSERT INTO academic_sessions(id,label,is_current,promoted_at) VALUES(6,'2027/2028',0,NULL);");
out.push("UPDATE settings SET value='0803 000 0000, 0906 111 2222' WHERE key='contact_phones';");
out.push("UPDATE settings SET value='support@nacosdelsu.org' WHERE key='support_email';");

// ---------- staff ----------
const staff = [
  { id: 1, role: 'SUPER_ADMIN', name: 'Demo Super Admin', email: 'admin@nacos.test', phone: '08030000001', dept: null },
  { id: 2, role: 'TREASURER', name: 'Amaka Obi', email: 'treasurer@nacos.test', phone: '08030000002', dept: null },
  { id: 3, role: 'FIN_SECRETARY', name: 'Yusuf Bello', email: 'finsec@nacos.test', phone: '08030000003', dept: null },
  { id: 4, role: 'FACULTY_PRESIDENT', name: 'Daniel Eze', email: 'president@nacos.test', phone: '08030000004', dept: null },
  { id: 5, role: 'DEPT_PRESIDENT', name: 'Ngozi Kalu', email: 'deptpres@nacos.test', phone: '08030000005', dept: 1 },
  { id: 6, role: 'DEPT_PRESIDENT', name: 'Tunde Salami', email: 'swepresident@nacos.test', phone: '08030000006', dept: 2 },
  { id: 7, role: 'DEPT_ADVISOR', name: 'Dr. Grace Onwuka', email: 'advisor@nacos.test', phone: '08030000007', dept: 1 },
  { id: 8, role: 'FACULTY_ADVISOR', name: 'Dr. Peter Odili', email: 'facultyadvisor@nacos.test', phone: '08030000008', dept: null },
  { id: 9, role: 'SUPER_ADMIN', name: 'Second Super Admin', email: 'secondadmin@nacos.test', phone: '08030000009', dept: null },
  { id: 10, role: 'TREASURER', name: 'Hauwa Mohammed', email: 'depttreasurer@nacos.test', phone: '08030000010', dept: 3 },
];
for (const s of staff) out.push(`INSERT INTO users(id,role,full_name,email,phone,department_id,password_hash,must_change_password,active) VALUES(${s.id},${q(s.role)},${q(s.name)},${q(s.email)},${q(s.phone)},${s.dept ?? 'NULL'},${q(STAFF_PASS)},0,1);`);

// ---------- students ----------
const students = [];
const usedNames = new Set();
const matricSeq = Object.fromEntries(DEPARTMENTS.map((d) => [d.id, 0]));
let studentId = 1001;
for (const dept of DEPARTMENTS) {
  for (let i = 0; i < 30; i++) {
    let name;
    for (let tries = 0; tries < 40; tries++) {
      const f = pick(firstNames), l = pick(lastNames);
      name = tries < 25 ? `${f} ${l}` : `${f} ${middleInitials[tries % 26]}. ${l}`;
      if (!usedNames.has(name)) break;
    }
    usedNames.add(name);
    const entryIdx = chance(0.15) ? 4 : chance(0.3) ? 3 : chance(0.35) ? 2 : chance(0.5) ? 1 : 0;
    const entryLevel = chance(0.18) ? '200' : '100';
    const inactive = chance(0.06);
    const lastIdx = inactive ? Math.max(entryIdx, CURRENT - 1 - between(1)) : CURRENT;
    const rawLevel = Number(entryLevel) + 100 * (lastIdx - entryIdx);
    let level;
    if (rawLevel > 400) level = lastIdx === CURRENT ? 'EXT' : '400';
    else level = String(rawLevel);
    if (!inactive && lastIdx === CURRENT && chance(0.04)) level = '400'; // promotes the "extension available" case
    const needsMatric = level !== '100' || chance(0.5);
    const seq = ++matricSeq[dept.id];
    const matric = needsMatric ? `${dept.code}/${String(2000 + entryIdx + 22).slice(2)}/${String(seq).padStart(4, '0')}` : null;
    const email = `${name.toLowerCase().replace(/[^a-z ]/g, '').replace(/ +/g, '.')}${studentId}@student.delsu.edu.ng`;
    const levelSession = lastIdx === CURRENT ? (level === '400' && chance(0.08) ? SESSIONS[CURRENT - 1].id : SESSIONS[CURRENT].id) : SESSIONS[lastIdx].id;
    students.push({ id: studentId, dept: dept.id, deptName: dept.name, name, email, matric, entryIdx, entryLevel, level, lastIdx, inactive, levelSession, phone: `080${String(40000000 + studentId).slice(-8)}` });
    out.push(`INSERT INTO users(id,role,full_name,email,phone,matric,level,department_id,password_hash,must_change_password,active,level_session_id) VALUES(${studentId},'STUDENT',${q(name)},${q(email)},${q(students.at(-1).phone)},${q(matric)},${q(level === 'EXT' ? '400' : level)},${dept.id},${q(STUDENT_PASS)},0,${inactive ? 0 : 1},${levelSession});`);
    if (level === 'EXT') out.push(`UPDATE users SET level='EXT' WHERE id=${studentId};`);
    studentId++;
  }
}

// level for a student at a given session index (before any promotion for older sessions)
const levelAt = (s, idx) => {
  if (idx < s.entryIdx || idx > s.lastIdx) return null;
  const n = Number(s.entryLevel) + 100 * (idx - s.entryIdx);
  return n > 400 ? 'EXT' : String(n);
};

// ---------- payout accounts ----------
const accounts = [
  { id: 10, label: 'Faculty Collection Account', bank: '058', number: '0123456789', name: 'NACOS DELSU', dept: null, status: 'ACTIVE', proposed: 2, sub: 'ACCT_demo_faculty' },
  { id: 11, label: 'Computer Science Department Account', bank: '033', number: '2098765432', name: 'NACOS DELSU CS', dept: 1, status: 'ACTIVE', proposed: 5, sub: 'ACCT_demo_cs' },
  { id: 12, label: 'Software Engineering Department Account', bank: '044', number: '1098765432', name: 'NACOS DELSU SWE', dept: 2, status: 'PENDING_OFFICER', proposed: 6, sub: null },
  { id: 13, label: 'Old Access Bank Account', bank: '044', number: '0011223344', name: 'NACOS DELSU OLD', dept: 1, status: 'REJECTED', proposed: 5, sub: null },
  { id: 14, label: 'Faculty Savings Account', bank: '057', number: '3344556677', name: 'NACOS DELSU SAVINGS', dept: null, status: 'ACTIVE', proposed: 3, sub: 'ACCT_demo_savings' },
];
for (const a of accounts) out.push(`INSERT INTO payout_accounts(id,label,bank_code,account_number,account_name,subaccount_code,department_id,status,proposed_by) VALUES(${a.id},${q(a.label)},${q(a.bank)},${q(a.number)},${q(a.name)},${q(a.sub)},${a.dept ?? 'NULL'},${q(a.status)},${a.proposed});`);
out.push(`UPDATE payout_accounts SET retire_status='PENDING_OFFICER', retire_by=2 WHERE id=14;`);

// ---------- dues ----------
const amounts = [200000, 200000, 250000, 250000, 250000];
const dues = [];
SESSIONS.forEach((s, idx) => {
  const active = { id: 100 + idx, name: `${s.label} Session Due`, amount: amounts[idx], session: s.id, account: 10, dept: null, level: null, status: 'ACTIVE', proposed: 2 };
  dues.push(active);
});
dues.push(
  { id: 110, name: 'Software Engineering Study Tour', amount: 150000, session: 1, account: 10, dept: 2, level: null, status: 'ACTIVE', proposed: 2 },
  { id: 111, name: 'Cybersecurity Certification Levy', amount: 200000, session: 2, account: 10, dept: 3, level: null, status: 'ACTIVE', proposed: 2 },
  { id: 112, name: 'Data Science Bootcamp', amount: 180000, session: 3, account: 10, dept: 4, level: null, status: 'ACTIVE', proposed: 2 },
  { id: 113, name: 'Final Year Project Levy', amount: 300000, session: 4, account: 10, dept: null, level: '400', status: 'ACTIVE', proposed: 2 },
  { id: 114, name: 'Industrial Training Levy', amount: 150000, session: 5, account: 11, dept: 1, level: null, status: 'ACTIVE', proposed: 5 },
  { id: 115, name: 'Faculty Dinner', amount: 500000, session: 5, account: 10, dept: null, level: '400', status: 'ACTIVE', proposed: 2 },
  { id: 200, name: 'Textbook Levy', amount: 120000, session: 5, account: 10, dept: 3, level: null, status: 'PENDING_OFFICER', proposed: 2 },
  { id: 201, name: 'Software Engineering Lab Levy', amount: 180000, session: 5, account: 10, dept: 2, level: null, status: 'PENDING_DEPT', proposed: 6 },
  { id: 202, name: 'Faculty Week Levy', amount: 100000, session: 5, account: 10, dept: null, level: null, status: 'PENDING_FACULTY', proposed: 5 },
  { id: 203, name: 'Sports Levy 2026', amount: 50000, session: 5, account: 10, dept: null, level: null, status: 'REJECTED', proposed: 2 },
  { id: 204, name: '2025 Christmas Carol Levy', amount: 50000, session: 4, account: 10, dept: null, level: null, status: 'INACTIVE', proposed: 2 },
);
for (const d of dues) out.push(`INSERT INTO dues(id,name,amount_kobo,maintenance_override_kobo,deadline,session_id,account_id,department_id,status,proposed_by) VALUES(${d.id},${q(d.name)},${d.amount},NULL,${q(SESSIONS.find((s) => s.id === d.session).end)},${d.session},${d.account},${d.dept ?? 'NULL'},${q(d.status)},${d.proposed});`);
for (const d of dues) {
  if (d.dept) out.push(`INSERT INTO due_departments(due_id,department_id) VALUES(${d.id},${d.dept});`);
  if (d.level) out.push(`INSERT INTO due_levels(due_id,level) VALUES(${d.id},${q(d.level)});`);
}

// ---------- obligations ----------
const obligations = [];
let obligationId = 2001;
for (const s of students) {
  for (let idx = s.entryIdx; idx <= s.lastIdx; idx++) {
    const level = levelAt(s, idx);
    if (!level) continue;
    const session = SESSIONS[idx];
    for (const d of dues) {
      if (d.session !== session.id || d.status !== 'ACTIVE') continue;
      if (d.dept && d.dept !== s.dept) continue;
      if (d.level && d.level !== level) continue;
      obligations.push({ id: obligationId, student: s, due: d, level, idx });
      out.push(`INSERT INTO obligations(id,user_id,due_id,level,requested) VALUES(${obligationId},${s.id},${d.id},${q(level)},0);`);
      obligationId++;
    }
  }
}

// ---------- payments, receipts, teller history ----------
let paymentId = 5001, receiptId = 7001, tellerId = 8001, receiptSeq = 1, tellerSeq = 1;
const bankCode = Object.fromEntries(accounts.map((a) => [a.id, a.bank]));
for (const o of obligations) {
  const age = CURRENT - o.idx;
  const roll = rnd();
  let status = 'NONE';
  if (o.idx === CURRENT) {
    if (roll < 0.52) status = 'SUCCESSFUL';
    else if (roll < 0.62) status = 'PENDING';
    else if (roll < 0.66) status = 'FAILED';
    else if (roll < 0.68) status = 'DUPLICATE';
  } else {
    if (roll < 0.84) status = 'SUCCESSFUL';
    else if (roll < 0.87) status = 'DUPLICATE';
    else if (roll < 0.9) status = 'FAILED';
    else if (roll < 0.92) status = 'PENDING';
  }
  if (status === 'NONE') continue;
  const method = status === 'SUCCESSFUL' && chance(0.3) ? 'TELLER' : 'PAYSTACK';
  const when = day(SESSIONS[o.idx].start, o.idx === CURRENT ? '2026-12-20' : SESSIONS[o.idx].end);
  const ref = method === 'TELLER' ? `TLR-${tellerId}-${randomBytes(4).toString('hex').toUpperCase()}` : `NCS-${randomBytes(8).toString('hex').toUpperCase()}`;
  const fee = method === 'TELLER' ? 0 : Math.round(o.due.amount * 0.015) + 10000;
  out.push(`INSERT INTO payments(id,reference,obligation_id,method,account_id,due_kobo,maintenance_kobo,fee_kobo,status,created_at,paid_at) VALUES(${paymentId},${q(ref)},${o.id},${q(method)},${o.due.account},${o.due.amount},10000,${fee},${q(status)},${q(when)},${status === 'SUCCESSFUL' ? q(when) : 'NULL'});`);
  if (status === 'SUCCESSFUL') {
    const code = `NCS-${SESSIONS[o.idx].label.slice(2, 4)}-${String(receiptSeq++).padStart(6, '0')}`;
    const snap = JSON.stringify({ name: o.student.name, matric: o.student.matric, department: o.student.deptName, due: o.due.name, session: SESSIONS[o.idx].label, amountKobo: o.due.amount, paidAt: when.replace(' ', 'T') + 'Z' });
    out.push(`INSERT INTO receipts(id,code,payment_id,snapshot) VALUES(${receiptId},${q(code)},${paymentId},${q(snap)});`);
    receiptId++;
    if (method === 'TELLER') {
      const t = tellerSeq++;
      out.push(`INSERT INTO teller_requests(id,obligation_id,bank,teller_number,paid_on,amount_kobo,photo_key,status,reason,reviewed_by,notes) VALUES(${tellerId},${o.id},${q(pick(BANKS))},${q('TRX' + String(100000 + t))},${q(when.slice(0, 10))},${o.due.amount},'teller/demo-slip.jpg','APPROVED',NULL,2,${q('Verified against bank statement.')});`);
      tellerId++;
    }
  }
  paymentId++;
}

// pending / rejected tellers on some unpaid current-session obligations
const pendingTellers = obligations.filter((o) => o.idx === CURRENT && chance(0.14)).slice(0, 34);
for (const o of pendingTellers) {
  const t = tellerSeq++;
  const rejected = chance(0.25);
  out.push(`INSERT INTO teller_requests(id,obligation_id,bank,teller_number,paid_on,amount_kobo,photo_key,status,reason,reviewed_by,notes) VALUES(${tellerId},${o.id},${q(pick(BANKS))},${q('TRX' + String(100000 + t))},${q(day('2026-10-01', '2026-12-20').slice(0, 10))},${o.due.amount},'teller/demo-slip.jpg',${q(rejected ? 'REJECTED' : 'PENDING')},${rejected ? q('Amount on teller does not match the due.') : 'NULL'},${rejected ? 2 : 'NULL'},${q(chance(0.5) ? 'Paid at the bank branch on campus.' : null)});`);
  tellerId++;
}

// ---------- requests ----------
let requestId = 9001;
const requestSeed = [
  { type: 'PROFILE', who: 3, payload: { field: 'department', value: 'Software Engineering' }, status: 'PENDING', decided: null, reason: null },
  { type: 'PROFILE', who: 4, payload: { field: 'level', value: '400' }, status: 'APPROVED', decided: 1, reason: null },
  { type: 'PROFILE', who: 5, payload: { field: 'matric', value: 'CSC/21/0099' }, status: 'REJECTED', decided: 1, reason: 'Matric number belongs to another student.' },
  { type: 'OLD_DUE', who: 6, payload: { dueId: 100 }, status: 'APPROVED', decided: 1, reason: null },
  { type: 'OLD_DUE', who: 7, payload: { dueId: 101 }, status: 'PENDING', decided: null, reason: null },
  { type: 'OLD_DUE', who: 8, payload: { dueId: 102 }, status: 'REJECTED', decided: 2, reason: 'That session is already closed.' },
  { type: 'MAINTENANCE_FEE', who: 1, payload: { amountKobo: 15000 }, status: 'PENDING', decided: null, reason: null },
  { type: 'MAINTENANCE_FEE', who: 1, payload: { amountKobo: 20000 }, status: 'APPROVED', decided: 4, reason: null },
];
for (const r of requestSeed) {
  out.push(`INSERT INTO requests(id,type,requested_by,payload,status,decided_by,reason) VALUES(${requestId},${q(r.type)},${students[r.who].id},${q(JSON.stringify(r.payload))},${q(r.status)},${r.decided ?? 'NULL'},${r.reason ? q(r.reason) : 'NULL'});`);
  requestId++;
}

// ---------- due edits ----------
out.push(`INSERT INTO due_edits(id,due_id,changes,status,proposed_by) VALUES(9501,100,${q(JSON.stringify({ amountKobo: 280000 }))},'PENDING_OFFICER',2);`);
out.push(`INSERT INTO due_edits(id,due_id,changes,status,proposed_by) VALUES(9502,101,${q(JSON.stringify({ maintenanceKobo: 15000 }))},'APPROVED',3);`);

// ---------- approvals ----------
let approvalId = 1;
for (const d of dues.filter((x) => x.status === 'ACTIVE')) out.push(`INSERT INTO approvals(id,entity,entity_id,admin_id,decision,reason,created_at) VALUES(${approvalId++},'DUE',${d.id},2,'APPROVED',NULL,${q(SESSIONS.find((s) => s.id === d.session).start + ' 10:00:00')});`);
for (const a of accounts.filter((x) => x.status === 'ACTIVE')) out.push(`INSERT INTO approvals(id,entity,entity_id,admin_id,decision,reason,created_at) VALUES(${approvalId++},'PAYOUT_ACCOUNT',${a.id},2,'APPROVED',NULL,'2025-09-20 11:00:00');`);
out.push(`INSERT INTO approvals(id,entity,entity_id,admin_id,decision,reason,created_at) VALUES(${approvalId++},'DUE_EDIT',9502,4,'APPROVED',NULL,'2026-04-02 12:00:00');`);
out.push(`INSERT INTO approvals(id,entity,entity_id,admin_id,decision,reason,created_at) VALUES(${approvalId++},'DUE',203,4,'REJECTED','Not approved by the faculty board.','2026-10-15 09:30:00');`);

// ---------- audit log (explicit ids so reruns do not duplicate) ----------
const actions = [
  ['DUE_PROPOSED', '100', '2026/2027 session due proposed'], ['DUE_EDIT_PROPOSED', '100', '{"amountKobo":280000}'],
  ['TELLER_DECISION', '8001', '{"approve":true}'], ['ADMIN_EDITED', '10', '{"role":"TREASURER"}'],
  ['SESSION_CURRENT', '5', '2026/2027 made current'], ['SETTINGS', 'contact_phones', '{"contact_phones":"0803 000 0000"}'],
  ['STUDENT_CORRECTED', '1007', '{"matric":"CSC/23/0007"}'], ['EXPORT', 'reports/transactions', 'CSV'],
  ['REFUND_RECORDED', '5004', '{"letter":"NACOS/REF/014"}'], ['TWO_FACTOR_CONFIRM', '2', 'enabled'],
  ['REQUEST_DECISION', '9001', '{"approve":false}'], ['DEPARTMENT_ADDED', '7', '{"name":"Cyber Forensics"}'],
];
let auditId = 5001;
for (let i = 0; i < 240; i++) {
  const [action, target, detail] = pick(actions);
  const actor = pick([1, 2, 3, 4, 5, 6, 9]);
  const when = day('2026-01-05', '2026-12-27');
  out.push(`INSERT OR IGNORE INTO audit_logs(id,actor_id,action,target,detail,created_at) VALUES(${auditId++},${actor},${q(action)},${q(target)},${q(detail)},${q(when)});`);
}

// ---------- security events ----------
const known = ['admin@nacos.test', 'treasurer@nacos.test', 'CSC/23/0004', 'student@nacos.test', 'president@nacos.test'];
let securityId = 6001;
for (let i = 0; i < 64; i++) {
  out.push(`INSERT INTO security_events(id,event,identifier,ip,created_at,resolved) VALUES(${securityId++},'LOGIN_FAILED',${q(pick(known))},${q(`102.89.${between(255)}.${between(255)}`)},${new Date(new Date('2026-11-01T00:00:00Z').getTime() + rnd() * 55 * 864e5).getTime()},${chance(0.25) ? 1 : 0});`);
}

console.log(out.join('\n'));
