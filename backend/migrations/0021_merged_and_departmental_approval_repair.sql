-- Repair rows left by the earlier direct-to-faculty mapping. A departmental
-- item that has no departmental-president approval must wait at PENDING_DEPT.
-- A PENDING_DEPT row that already has a PENDING_FACULTY approval has finished
-- the departmental stage and belongs with the faculty president.

UPDATE dues SET status='PENDING_DEPT'
  WHERE status='PENDING_FACULTY'
  AND (department_id IS NOT NULL OR EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=dues.id))
  AND NOT EXISTS(SELECT 1 FROM approvals a WHERE a.entity='dues' AND a.entity_id=dues.id AND a.decision='PENDING_FACULTY');

UPDATE dues SET status='PENDING_FACULTY'
  WHERE status='PENDING_DEPT'
  AND EXISTS(SELECT 1 FROM approvals a WHERE a.entity='dues' AND a.entity_id=dues.id AND a.decision='PENDING_FACULTY');

UPDATE due_edits SET status='PENDING_DEPT'
  WHERE status='PENDING_FACULTY'
  AND ((SELECT d.department_id FROM dues d WHERE d.id=due_edits.due_id) IS NOT NULL
    OR EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=due_edits.due_id))
  AND NOT EXISTS(SELECT 1 FROM approvals a WHERE a.entity='due_edits' AND a.entity_id=due_edits.id AND a.decision='PENDING_FACULTY');

UPDATE due_edits SET status='PENDING_FACULTY'
  WHERE status='PENDING_DEPT'
  AND EXISTS(SELECT 1 FROM approvals a WHERE a.entity='due_edits' AND a.entity_id=due_edits.id AND a.decision='PENDING_FACULTY');

UPDATE payout_accounts SET status='PENDING_DEPT'
  WHERE status='PENDING_FACULTY' AND department_id IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM approvals a WHERE a.entity='payout_accounts' AND a.entity_id=payout_accounts.id AND a.decision='PENDING_FACULTY');

UPDATE payout_accounts SET status='PENDING_FACULTY'
  WHERE status='PENDING_DEPT'
  AND EXISTS(SELECT 1 FROM approvals a WHERE a.entity='payout_accounts' AND a.entity_id=payout_accounts.id AND a.decision='PENDING_FACULTY');

UPDATE payout_accounts SET retire_status='PENDING_DEPT'
  WHERE retire_status='PENDING_FACULTY' AND department_id IS NOT NULL;
