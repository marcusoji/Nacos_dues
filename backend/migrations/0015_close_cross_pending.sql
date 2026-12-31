-- Existing rows may have both a Paystack attempt and a teller waiting. Keep the
-- Paystack attempt so it can be checked against Paystack; close the teller with a
-- clear reason. The student can resubmit the same teller if Paystack did not go through.
UPDATE teller_requests SET status='REJECTED',
  reason='A Paystack payment for this due is still pending. Check it first; if it did not go through, submit this teller again.'
WHERE status='PENDING'
  AND obligation_id IN (SELECT obligation_id FROM payments WHERE status='PENDING');
