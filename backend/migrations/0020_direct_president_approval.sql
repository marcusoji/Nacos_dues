-- Proposals now go straight to one president. A single-department item waits for
-- that departmental president; a merged or faculty-wide item waits for the faculty
-- president. Move any pending old-chain rows onto the new stages.
UPDATE dues SET status = CASE
    WHEN department_id IS NOT NULL THEN 'PENDING_DEPT'
    WHEN (SELECT COUNT(*) FROM due_departments x WHERE x.due_id=dues.id)=1 THEN 'PENDING_DEPT'
    ELSE 'PENDING_FACULTY' END
  WHERE status='PENDING_OFFICER';

UPDATE dues SET status='PENDING_FACULTY'
  WHERE status='PENDING_DEPT' AND department_id IS NULL
  AND (SELECT COUNT(*) FROM due_departments x WHERE x.due_id=dues.id)>1;

UPDATE due_edits SET status = CASE
    WHEN (SELECT d.department_id FROM dues d WHERE d.id=due_edits.due_id) IS NOT NULL THEN 'PENDING_DEPT'
    WHEN (SELECT COUNT(*) FROM due_departments x WHERE x.due_id=due_edits.due_id)=1 THEN 'PENDING_DEPT'
    ELSE 'PENDING_FACULTY' END
  WHERE status='PENDING_OFFICER';

UPDATE due_edits SET status='PENDING_FACULTY'
  WHERE status='PENDING_DEPT'
  AND (SELECT COUNT(*) FROM due_departments x WHERE x.due_id=due_edits.due_id)>1;

UPDATE payout_accounts SET status = CASE
    WHEN department_id IS NULL THEN 'PENDING_FACULTY' ELSE 'PENDING_DEPT' END
  WHERE status='PENDING_OFFICER';

UPDATE payout_accounts SET retire_status = CASE
    WHEN department_id IS NULL THEN 'PENDING_FACULTY' ELSE 'PENDING_DEPT' END
  WHERE retire_status='PENDING_OFFICER';
