ALTER TABLE users ADD COLUMN level_session_id INTEGER REFERENCES academic_sessions(id);
INSERT INTO settings VALUES('maintenance_fee_kobo','10000'),('paystack_bps','150'),('paystack_flat_kobo','10000'),('paystack_waive_below_kobo','250000'),('paystack_cap_kobo','200000');
