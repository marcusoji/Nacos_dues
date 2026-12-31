// Saves every current-session due a student owes, so later level changes never erase it. Safe to repeat.
export const SYNC = `INSERT OR IGNORE INTO obligations(user_id,due_id,level)
SELECT u.id,d.id,u.level FROM users u
JOIN academic_sessions s ON s.is_current=1 AND u.level_session_id=s.id
JOIN dues d ON d.session_id=s.id AND d.status='ACTIVE'
WHERE u.role='STUDENT' AND u.active=1
AND (NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id) OR EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id AND x.department_id=u.department_id))
AND (NOT EXISTS(SELECT 1 FROM due_levels l WHERE l.due_id=d.id) OR EXISTS(SELECT 1 FROM due_levels l WHERE l.due_id=d.id AND l.level=u.level))`;
// A graduate who asks for a current-session due becomes an extension student. ?1 student.
export const GRADUATE_TO_EXT = `UPDATE users SET level='EXT', level_session_id=(SELECT id FROM academic_sessions WHERE is_current=1)
  WHERE id=? AND level='400' AND level_session_id<>(SELECT id FROM academic_sessions WHERE is_current=1)`;
// After an extension student clears every current-session due, return to 400++ (previous session).
export const REVERT_EXTENSION = `UPDATE users SET level='400', level_session_id=(SELECT id FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1) ORDER BY label DESC LIMIT 1)
  WHERE id=? AND role='STUDENT' AND level='EXT'
  AND EXISTS(SELECT 1 FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1))
  AND NOT EXISTS(SELECT 1 FROM obligations o JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id
    WHERE o.user_id=users.id AND s.is_current=1 AND d.legacy=0
    AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL'))`;
// The latest session before the current one.
export const PREVIOUS_SESSION = `SELECT id FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1) ORDER BY label DESC LIMIT 1`;
export const PREVIOUS_SESSION_ROW = `SELECT id,label FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1) ORDER BY label DESC LIMIT 1`;
// Active dues from the previous session that can be copied into the current session. ?1 source session, ?2 target session, ?3 user's departments, ?4 strict officer scope.
export const CARRY_FORWARD_CANDIDATES = `SELECT d.id,d.name,d.amount_kobo,d.maintenance_override_kobo,d.department_id,d.account_id,a.label account_label,
  (SELECT group_concat(x.department_id) FROM due_departments x WHERE x.due_id=d.id) department_ids,
  (SELECT group_concat(dp.name, ', ') FROM due_departments x JOIN departments dp ON dp.id=x.department_id WHERE x.due_id=d.id) department_names,
  (SELECT group_concat(l.level, ', ') FROM due_levels l WHERE l.due_id=d.id) levels
  FROM dues d JOIN payout_accounts a ON a.id=d.account_id
  WHERE d.session_id=?1 AND d.status='ACTIVE' AND d.legacy=0 AND a.status='ACTIVE'
  AND (
    (?4=1 AND (
      (?3='' AND NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id) AND d.department_id IS NULL)
      OR (?3<>'' AND (EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id AND instr(','||?3||',', ','||x.department_id||',')>0)
        OR (NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id) AND d.department_id IS NOT NULL AND instr(','||?3||',', ','||d.department_id||',')>0)))
    ))
    OR (?4=0 AND (?3='' OR EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id AND instr(','||?3||',', ','||x.department_id||',')>0)
      OR (NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id) AND d.department_id IS NOT NULL AND instr(','||?3||',', ','||d.department_id||',')>0)))
  )
  AND NOT EXISTS(SELECT 1 FROM dues n WHERE n.session_id=?2 AND n.replaces_due_id=d.id)
  ORDER BY d.name`;
// Copy every eligible due when a future session is created. ?1 target session, ?2 proposer, ?3 source session.
export const AUTO_CARRY_DUES = `INSERT OR IGNORE INTO dues(name,amount_kobo,maintenance_override_kobo,deadline,session_id,account_id,department_id,status,replaces_due_id,proposed_by)
  SELECT d.name,d.amount_kobo,d.maintenance_override_kobo,NULL,?1,d.account_id,d.department_id,
    CASE WHEN d.department_id IS NOT NULL OR (SELECT COUNT(*) FROM due_departments x WHERE x.due_id=d.id)=1 THEN 'PENDING_DEPT' ELSE 'PENDING_FACULTY' END,
    d.id,?2
  FROM dues d JOIN payout_accounts a ON a.id=d.account_id
  WHERE d.session_id=?3 AND d.status='ACTIVE' AND d.legacy=0 AND a.status='ACTIVE'
  AND NOT EXISTS(SELECT 1 FROM dues n WHERE n.session_id=?1 AND n.replaces_due_id=d.id)`;
export const AUTO_CARRY_DEPARTMENTS = `INSERT OR IGNORE INTO due_departments(due_id,department_id)
  SELECT n.id,x.department_id FROM dues n JOIN due_departments x ON x.due_id=n.replaces_due_id
  WHERE n.session_id=?1 AND n.replaces_due_id IN(SELECT id FROM dues WHERE session_id=?2)`;
export const AUTO_CARRY_LEVELS = `INSERT OR IGNORE INTO due_levels(due_id,level)
  SELECT n.id,x.level FROM dues n JOIN due_levels x ON x.due_id=n.replaces_due_id
  WHERE n.session_id=?1 AND n.replaces_due_id IN(SELECT id FROM dues WHERE session_id=?2)`;
// Copy one due as a pending proposal. ?1 target session, ?2 proposer, ?3 source due, ?4 source session, ?5 target session.
export const CARRY_FORWARD_DUE = `INSERT INTO dues(name,amount_kobo,maintenance_override_kobo,deadline,session_id,account_id,department_id,status,replaces_due_id,proposed_by)
  SELECT d.name,d.amount_kobo,d.maintenance_override_kobo,NULL,?,d.account_id,d.department_id,
    CASE WHEN d.department_id IS NOT NULL OR (SELECT COUNT(*) FROM due_departments x WHERE x.due_id=d.id)=1 THEN 'PENDING_DEPT' ELSE 'PENDING_FACULTY' END,
    d.id,?
  FROM dues d JOIN payout_accounts a ON a.id=d.account_id
  WHERE d.id=? AND d.session_id=? AND d.status='ACTIVE' AND d.legacy=0 AND a.status='ACTIVE'
  AND NOT EXISTS(SELECT 1 FROM dues n WHERE n.session_id=? AND n.replaces_due_id=d.id)`;
// Copy the source due's department and level rules onto the copy. ?1 target session, ?2 source due, ?3 source session.
export const CARRY_FORWARD_DEPARTMENTS = `INSERT OR IGNORE INTO due_departments(due_id,department_id)
  SELECT n.id,x.department_id FROM dues n JOIN due_departments x ON x.due_id=n.replaces_due_id
  WHERE n.session_id=? AND n.replaces_due_id=? AND n.replaces_due_id IN(SELECT id FROM dues WHERE session_id=?)`;
export const CARRY_FORWARD_LEVELS = `INSERT OR IGNORE INTO due_levels(due_id,level)
  SELECT n.id,x.level FROM dues n JOIN due_levels x ON x.due_id=n.replaces_due_id
  WHERE n.session_id=? AND n.replaces_due_id=? AND n.replaces_due_id IN(SELECT id FROM dues WHERE session_id=?)`;
// Any student profile can be moved to 400++. ?1 student.
export const SET_LEVEL_400_PLUS = `UPDATE users SET level='400', level_session_id=(SELECT id FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1) ORDER BY label DESC LIMIT 1)
  WHERE id=? AND role='STUDENT'`;
// A mistaken 400 registration becomes 400++. ?1 student.
export const CORRECT_TO_400_PLUS = `UPDATE users SET level='400', level_session_id=(SELECT id FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1) ORDER BY label DESC LIMIT 1)
  WHERE id=? AND role='STUDENT' AND level='400' AND (level_session_id IS NULL OR level_session_id=(SELECT id FROM academic_sessions WHERE is_current=1))`;
// Put a student on the current session at the given level. ?1 level, ?2 student.
export const SET_LEVEL_CURRENT = `UPDATE users SET level=?, level_session_id=(SELECT id FROM academic_sessions WHERE is_current=1) WHERE id=? AND role='STUDENT'`;
export const MAINTENANCE_FEE = `SELECT value FROM settings WHERE key='maintenance_fee_kobo'`;
// Current-session dues created by that registration. ?1 student.
export const MISTAKEN_CURRENT_DUES = `SELECT o.id,d.name,
  EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id) has_payment,
  EXISTS(SELECT 1 FROM teller_requests t WHERE t.obligation_id=o.id) has_teller
  FROM obligations o JOIN dues d ON d.id=o.due_id
  WHERE o.user_id=? AND d.session_id=(SELECT id FROM academic_sessions WHERE is_current=1) AND d.legacy=0`;
// Remove those dues, but never touch one with payment or teller history. ?1 student.
export const DELETE_MISTAKEN_CURRENT_DUES = `DELETE FROM obligations WHERE user_id=? AND due_id IN (SELECT id FROM dues WHERE session_id=(SELECT id FROM academic_sessions WHERE is_current=1) AND legacy=0)
  AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=obligations.id)
  AND NOT EXISTS(SELECT 1 FROM teller_requests t WHERE t.obligation_id=obligations.id)`;
// Earlier-session dues a student can still ask to pay. ?1 department, ?2 student.
export const OLD_DUES = `SELECT d.id,d.name,d.amount_kobo,s.label session FROM dues d JOIN academic_sessions s ON s.id=d.session_id
  WHERE d.status='ACTIVE' AND s.label<(SELECT label FROM academic_sessions WHERE is_current=1)
  AND (NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id) OR EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id AND x.department_id=?1))
  AND NOT EXISTS(SELECT 1 FROM obligations o WHERE o.due_id=d.id AND o.user_id=?2)`;
// ?1 = session being made current. Run in this order inside one batch.
export const MAKE_CURRENT = [
  `UPDATE users SET level=CASE level WHEN '100' THEN '200' WHEN '200' THEN '300' WHEN '300' THEN '400' ELSE level END, level_session_id=?1
   WHERE role='STUDENT' AND level<>'400' AND level_session_id IS NOT NULL AND active=1
   AND EXISTS(SELECT 1 FROM academic_sessions WHERE id=?1 AND promoted_at IS NULL)`,
  `UPDATE users SET level_session_id=?1 WHERE role='STUDENT' AND level_session_id IS NULL AND active=1 AND EXISTS(SELECT 1 FROM academic_sessions WHERE id=?1)`,
  `UPDATE academic_sessions SET is_current=0 WHERE id<>?1 AND EXISTS(SELECT 1 FROM academic_sessions WHERE id=?1)`,
  `UPDATE academic_sessions SET is_current=1, promoted_at=COALESCE(promoted_at,CURRENT_TIMESTAMP) WHERE id=?1`,
];

// Teller approval: one batch. ?1 teller id, ?2 reference, ?3 officer id, ?4 receipt code. Does nothing unless still PENDING.
export const APPROVE_TELLER = [
  `INSERT INTO payments(reference,obligation_id,method,account_id,due_kobo,maintenance_kobo,fee_kobo,status,paid_at,legacy,legacy_session,teller_request_id,accounting_date,accounting_session_id)
   SELECT ?2,t.obligation_id,'TELLER',d.account_id,t.amount_kobo,0,0,'SUCCESSFUL',CURRENT_TIMESTAMP,t.legacy,t.legacy_session,t.id,date(t.paid_on),
     (SELECT s.id FROM academic_sessions s WHERE s.promoted_at IS NOT NULL
       AND date(t.paid_on)>=date(s.promoted_at)
       AND date(t.paid_on)<COALESCE((SELECT MIN(date(x.promoted_at)) FROM academic_sessions x WHERE x.promoted_at IS NOT NULL AND date(x.promoted_at)>date(s.promoted_at)),'9999-12-31')
       ORDER BY date(s.promoted_at) DESC LIMIT 1)
   FROM teller_requests t JOIN obligations o ON o.id=t.obligation_id JOIN dues d ON d.id=o.due_id WHERE t.id=?1 AND t.status='PENDING'`,
  `INSERT INTO receipts(code,payment_id,snapshot) SELECT ?4,p.id,json_object('name',u.full_name,'matric',u.matric,'department',dp.name,'due',COALESCE(t.legacy_due,d.name),'session',COALESCE(t.legacy_session,s.label),'amountKobo',p.due_kobo,'paidAt',t.paid_on)
   FROM payments p JOIN teller_requests t ON t.obligation_id=p.obligation_id AND t.id=?1 JOIN obligations o ON o.id=p.obligation_id JOIN users u ON u.id=o.user_id LEFT JOIN departments dp ON dp.id=u.department_id JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id WHERE p.reference=?2`,
  `UPDATE teller_requests SET status='APPROVED', reviewed_by=?3 WHERE id=?1 AND status='PENDING'`,
  `UPDATE users SET level='400', level_session_id=(SELECT id FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1) ORDER BY label DESC LIMIT 1)
   WHERE id=(SELECT o.user_id FROM teller_requests t JOIN obligations o ON o.id=t.obligation_id WHERE t.id=?1) AND role='STUDENT' AND level='EXT'
   AND EXISTS(SELECT 1 FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1))
   AND NOT EXISTS(SELECT 1 FROM obligations o JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id
     WHERE o.user_id=users.id AND s.is_current=1 AND d.legacy=0
     AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL'))`,
];
