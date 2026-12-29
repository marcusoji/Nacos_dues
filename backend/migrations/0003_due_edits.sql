CREATE TABLE due_edits(id INTEGER PRIMARY KEY, due_id INTEGER NOT NULL REFERENCES dues(id), changes TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN('PENDING_OFFICER','PENDING_DEPT','PENDING_FACULTY','APPROVED','REJECTED')), proposed_by INTEGER NOT NULL REFERENCES users(id));
INSERT INTO settings VALUES('association_name','NACOS DELSU'),('contact_phones',''),('support_email','');
