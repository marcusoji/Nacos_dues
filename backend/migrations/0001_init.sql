CREATE TABLE departments(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE users(id INTEGER PRIMARY KEY, role TEXT NOT NULL CHECK(role IN('STUDENT','SUPER_ADMIN','FACULTY_PRESIDENT','DEPT_PRESIDENT','TREASURER','FIN_SECRETARY','DEPT_ADVISOR','FACULTY_ADVISOR')),
 full_name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, phone TEXT, matric TEXT UNIQUE, level TEXT CHECK(level IN('100','200','300','400','EXT')),
 department_id INTEGER REFERENCES departments(id), password_hash TEXT NOT NULL, must_change_password INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE login_sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE TABLE reset_tokens(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE TABLE academic_sessions(id INTEGER PRIMARY KEY, label TEXT NOT NULL UNIQUE, is_current INTEGER NOT NULL DEFAULT 0, promoted_at TEXT);
CREATE UNIQUE INDEX one_current ON academic_sessions(is_current) WHERE is_current=1;
CREATE TABLE payout_accounts(id INTEGER PRIMARY KEY, label TEXT NOT NULL, bank_code TEXT NOT NULL, account_number TEXT NOT NULL, account_name TEXT NOT NULL, subaccount_code TEXT UNIQUE,
 department_id INTEGER REFERENCES departments(id), status TEXT NOT NULL CHECK(status IN('PENDING_OFFICER','PENDING_DEPT','PENDING_FACULTY','ACTIVE','REJECTED','RETIRED')), proposed_by INTEGER NOT NULL REFERENCES users(id));
CREATE TABLE dues(id INTEGER PRIMARY KEY, name TEXT NOT NULL, amount_kobo INTEGER NOT NULL CHECK(amount_kobo>0), maintenance_override_kobo INTEGER, deadline TEXT,
 session_id INTEGER NOT NULL REFERENCES academic_sessions(id), account_id INTEGER NOT NULL REFERENCES payout_accounts(id), department_id INTEGER REFERENCES departments(id),
 status TEXT NOT NULL CHECK(status IN('PENDING_OFFICER','PENDING_DEPT','PENDING_FACULTY','ACTIVE','REJECTED','INACTIVE')), replaces_due_id INTEGER REFERENCES dues(id), proposed_by INTEGER NOT NULL REFERENCES users(id));
CREATE TABLE due_departments(due_id INTEGER REFERENCES dues(id), department_id INTEGER REFERENCES departments(id), PRIMARY KEY(due_id,department_id));
CREATE TABLE due_levels(due_id INTEGER REFERENCES dues(id), level TEXT, PRIMARY KEY(due_id,level));
CREATE TABLE obligations(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), due_id INTEGER NOT NULL REFERENCES dues(id), level TEXT NOT NULL, requested INTEGER NOT NULL DEFAULT 0, UNIQUE(user_id,due_id));
CREATE TABLE payments(id INTEGER PRIMARY KEY, reference TEXT NOT NULL UNIQUE, obligation_id INTEGER NOT NULL REFERENCES obligations(id), method TEXT NOT NULL CHECK(method IN('PAYSTACK','TELLER')),
 account_id INTEGER NOT NULL REFERENCES payout_accounts(id), due_kobo INTEGER NOT NULL, maintenance_kobo INTEGER NOT NULL, fee_kobo INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','SUCCESSFUL','FAILED','DUPLICATE','REFUNDED')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, paid_at TEXT);
CREATE UNIQUE INDEX paid_once ON payments(obligation_id) WHERE status='SUCCESSFUL';
CREATE TABLE receipts(id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, payment_id INTEGER NOT NULL UNIQUE REFERENCES payments(id), snapshot TEXT NOT NULL, cancelled_at TEXT);
CREATE TABLE teller_requests(id INTEGER PRIMARY KEY, obligation_id INTEGER NOT NULL REFERENCES obligations(id), bank TEXT NOT NULL, teller_number TEXT NOT NULL, paid_on TEXT NOT NULL, amount_kobo INTEGER NOT NULL, photo_key TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','APPROVED','REJECTED')), reason TEXT, reviewed_by INTEGER REFERENCES users(id));
CREATE UNIQUE INDEX teller_once ON teller_requests(bank,teller_number) WHERE status<>'REJECTED';
-- old-due, profile-change and maintenance-fee requests
CREATE TABLE requests(id INTEGER PRIMARY KEY, type TEXT NOT NULL CHECK(type IN('OLD_DUE','PROFILE','MAINTENANCE_FEE')), requested_by INTEGER NOT NULL REFERENCES users(id), payload TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','APPROVED','REJECTED')), decided_by INTEGER REFERENCES users(id), reason TEXT);
CREATE TABLE approvals(id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, admin_id INTEGER NOT NULL REFERENCES users(id), decision TEXT NOT NULL, reason TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE audit_logs(id INTEGER PRIMARY KEY, actor_id INTEGER, action TEXT NOT NULL, target TEXT, detail TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT,'audit log is read only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT,'audit log is read only'); END;
CREATE TABLE security_events(id INTEGER PRIMARY KEY, event TEXT NOT NULL, identifier TEXT, ip TEXT, created_at INTEGER NOT NULL, resolved INTEGER NOT NULL DEFAULT 0);
INSERT INTO departments(name) VALUES('Computer Science'),('Software Engineering'),('Cybersecurity'),('Data Science'),('Information Technology'),('Information Systems');
