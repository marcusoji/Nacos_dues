CREATE TABLE session_edits(id INTEGER PRIMARY KEY, session_id INTEGER NOT NULL REFERENCES academic_sessions(id),
 previous_label TEXT NOT NULL, proposed_label TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN('PENDING_FACULTY','APPROVED','REJECTED')) DEFAULT 'PENDING_FACULTY',
 proposed_by INTEGER NOT NULL REFERENCES users(id), decided_by INTEGER REFERENCES users(id), reason TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, decided_at TEXT);
CREATE UNIQUE INDEX one_pending_session_edit ON session_edits(session_id) WHERE status='PENDING_FACULTY';
