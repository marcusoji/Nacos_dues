-- A Paystack payment that is already pending must not be marked successful while a
-- different teller for the same due is waiting for review.
CREATE TRIGGER IF NOT EXISTS payments_block_pending_teller_update
BEFORE UPDATE OF status ON payments
WHEN NEW.status='SUCCESSFUL'
  AND EXISTS(SELECT 1 FROM teller_requests WHERE obligation_id=NEW.obligation_id AND status='PENDING' AND id<>COALESCE(NEW.teller_request_id,-1))
BEGIN
  SELECT RAISE(ABORT,'A teller for this due is waiting for review');
END;
