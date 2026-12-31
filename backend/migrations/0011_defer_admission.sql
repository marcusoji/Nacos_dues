-- Deferred admission requests keep the signed letter with the request.
CREATE TABLE requests_new(id INTEGER PRIMARY KEY, type TEXT NOT NULL CHECK(type IN('OLD_DUE','PROFILE','MAINTENANCE_FEE','DEFER_ADMISSION')),
 requested_by INTEGER NOT NULL REFERENCES users(id), payload TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','APPROVED','REJECTED')), decided_by INTEGER REFERENCES users(id), reason TEXT,
 letter_key TEXT, letter_name TEXT);
INSERT INTO requests_new(id,type,requested_by,payload,status,decided_by,reason)
 SELECT id,type,requested_by,payload,status,decided_by,reason FROM requests;
DROP TABLE requests;
ALTER TABLE requests_new RENAME TO requests;
