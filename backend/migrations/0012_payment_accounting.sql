-- Accounting session is the session active on the date the money was paid.
-- The due/receipt session stays on the due row and receipt snapshot.
ALTER TABLE payments ADD COLUMN accounting_session_id INTEGER REFERENCES academic_sessions(id);
ALTER TABLE payments ADD COLUMN accounting_date TEXT;
ALTER TABLE payments ADD COLUMN teller_request_id INTEGER REFERENCES teller_requests(id);
CREATE INDEX payments_accounting_session ON payments(accounting_session_id);
CREATE INDEX payments_accounting_date ON payments(accounting_date);

UPDATE payments SET teller_request_id = CAST(substr(reference, 5) AS INTEGER)
WHERE method = 'TELLER' AND reference LIKE 'TLR-%';

UPDATE payments SET accounting_date = COALESCE(
  (SELECT date(t.paid_on) FROM teller_requests t WHERE t.id = payments.teller_request_id),
  date(COALESCE(paid_at, created_at))
);

UPDATE payments SET accounting_session_id = (
  SELECT s.id FROM academic_sessions s
  WHERE s.promoted_at IS NOT NULL
    AND payments.accounting_date >= date(s.promoted_at)
    AND payments.accounting_date < COALESCE(
      (SELECT MIN(date(x.promoted_at)) FROM academic_sessions x
       WHERE x.promoted_at IS NOT NULL AND date(x.promoted_at) > date(s.promoted_at)),
      '9999-12-31')
  ORDER BY date(s.promoted_at) DESC
  LIMIT 1
)
WHERE accounting_date IS NOT NULL;
