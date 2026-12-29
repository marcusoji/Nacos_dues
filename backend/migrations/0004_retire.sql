ALTER TABLE payout_accounts ADD COLUMN retire_status TEXT CHECK(retire_status IN('PENDING_OFFICER','PENDING_DEPT','PENDING_FACULTY'));
ALTER TABLE payout_accounts ADD COLUMN retire_by INTEGER REFERENCES users(id);
