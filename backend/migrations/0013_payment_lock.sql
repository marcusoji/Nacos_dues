-- One live payment attempt per due. The API checks first, but the index closes the
-- gap when two requests arrive at the same time.
UPDATE payments SET status='FAILED'
WHERE status='PENDING'
  AND id NOT IN (SELECT MAX(id) FROM payments WHERE status='PENDING' GROUP BY obligation_id);

CREATE UNIQUE INDEX payments_pending_once ON payments(obligation_id) WHERE status='PENDING';

UPDATE teller_requests SET status='REJECTED', reason=COALESCE(reason,'Closed as a duplicate pending request')
WHERE status='PENDING'
  AND id NOT IN (SELECT MAX(id) FROM teller_requests WHERE status='PENDING' GROUP BY obligation_id);

CREATE UNIQUE INDEX teller_pending_once ON teller_requests(obligation_id) WHERE status='PENDING';
