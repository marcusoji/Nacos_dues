-- A due cannot have a Paystack attempt and a teller attempt waiting at the same time.
-- The route checks are the friendly path; these triggers close the simultaneous-request gap.
CREATE TRIGGER IF NOT EXISTS payments_block_pending_teller
BEFORE INSERT ON payments
WHEN NEW.status='PENDING'
  AND EXISTS(SELECT 1 FROM teller_requests WHERE obligation_id=NEW.obligation_id AND status='PENDING')
BEGIN
  SELECT RAISE(ABORT,'A teller for this due is waiting for review');
END;

CREATE TRIGGER IF NOT EXISTS tellers_block_pending_payment
BEFORE INSERT ON teller_requests
WHEN NEW.status='PENDING'
  AND EXISTS(SELECT 1 FROM payments WHERE obligation_id=NEW.obligation_id AND status='PENDING')
BEGIN
  SELECT RAISE(ABORT,'A payment for this due is waiting for confirmation');
END;
