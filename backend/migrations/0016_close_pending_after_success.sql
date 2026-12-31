-- A teller must never stay pending once the same due is already paid. Older rows can
-- exist because the cross-pending triggers were added later; close them with a reason.
UPDATE teller_requests SET status='REJECTED',
  reason='A payment for this due is already successful. This teller was closed; contact the finance office if you paid twice.'
WHERE status='PENDING'
  AND EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=teller_requests.obligation_id AND p.status='SUCCESSFUL');

CREATE TRIGGER IF NOT EXISTS tellers_block_successful_payment
BEFORE INSERT ON teller_requests
WHEN NEW.status='PENDING'
  AND EXISTS(SELECT 1 FROM payments WHERE obligation_id=NEW.obligation_id AND status='SUCCESSFUL')
BEGIN
  SELECT RAISE(ABORT,'This due is already paid');
END;

CREATE TRIGGER IF NOT EXISTS payments_block_other_pending_teller
BEFORE INSERT ON payments
WHEN NEW.status='SUCCESSFUL'
  AND EXISTS(SELECT 1 FROM teller_requests WHERE obligation_id=NEW.obligation_id AND status='PENDING' AND id<>COALESCE(NEW.teller_request_id,-1))
BEGIN
  SELECT RAISE(ABORT,'A teller for this due is waiting for review');
END;
