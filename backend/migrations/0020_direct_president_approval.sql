-- Remove the second-officer stage. A proposal that involves one or more
-- departments goes to the relevant departmental president first, then to the
-- faculty president for final approval. A faculty-wide proposal goes straight
-- to the faculty president.
--
-- Old PENDING_OFFICER rows have not had a president review yet. Old
-- PENDING_DEPT rows already passed the departmental president, so they move to
-- the faculty president.

UPDATE dues SET status = CASE
    WHEN department_id IS NOT NULL THEN 'PENDING_DEPT'
    WHEN (SELECT COUNT(*) FROM due_departments x WHERE x.due_id=dues.id) >= 1 THEN 'PENDING_DEPT'
    ELSE 'PENDING_FACULTY' END
  WHERE status='PENDING_OFFICER';

UPDATE dues SET status='PENDING_FACULTY' WHERE status='PENDING_DEPT';

UPDATE due_edits SET status = CASE
    WHEN (SELECT d.department_id FROM dues d WHERE d.id=due_edits.due_id) IS NOT NULL THEN 'PENDING_DEPT'
    WHEN (SELECT COUNT(*) FROM due_departments x WHERE x.due_id=due_edits.due_id) >= 1 THEN 'PENDING_DEPT'
    ELSE 'PENDING_FACULTY' END
  WHERE status='PENDING_OFFICER';

UPDATE due_edits SET status='PENDING_FACULTY' WHERE status='PENDING_DEPT';

UPDATE payout_accounts SET status = CASE
    WHEN department_id IS NULL THEN 'PENDING_FACULTY' ELSE 'PENDING_DEPT' END
  WHERE status='PENDING_OFFICER';

UPDATE payout_accounts SET status='PENDING_FACULTY' WHERE status='PENDING_DEPT';

UPDATE payout_accounts SET retire_status = CASE
    WHEN department_id IS NULL THEN 'PENDING_FACULTY' ELSE 'PENDING_DEPT' END
  WHERE retire_status='PENDING_OFFICER';

UPDATE payout_accounts SET retire_status='PENDING_FACULTY' WHERE retire_status='PENDING_DEPT';
