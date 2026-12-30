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
// The latest session before the current one.
export const PREVIOUS_SESSION = `SELECT id FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1) ORDER BY label DESC LIMIT 1`;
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
   WHERE role='STUDENT' AND level<>'400' AND level_session_id IS NOT NULL
   AND EXISTS(SELECT 1 FROM academic_sessions WHERE id=?1 AND promoted_at IS NULL)`,
  `UPDATE users SET level_session_id=?1 WHERE role='STUDENT' AND level_session_id IS NULL AND EXISTS(SELECT 1 FROM academic_sessions WHERE id=?1)`,
  `UPDATE academic_sessions SET is_current=0 WHERE id<>?1 AND EXISTS(SELECT 1 FROM academic_sessions WHERE id=?1)`,
  `UPDATE academic_sessions SET is_current=1, promoted_at=COALESCE(promoted_at,CURRENT_TIMESTAMP) WHERE id=?1`,
];

// Teller approval: one batch. ?1 teller id, ?2 reference, ?3 officer id, ?4 receipt code. Does nothing unless still PENDING.
export const APPROVE_TELLER = [
  `INSERT INTO payments(reference,obligation_id,method,account_id,due_kobo,maintenance_kobo,fee_kobo,status,paid_at,legacy,legacy_session)
   SELECT ?2,t.obligation_id,'TELLER',d.account_id,d.amount_kobo,0,0,'SUCCESSFUL',CURRENT_TIMESTAMP,t.legacy,t.legacy_session FROM teller_requests t JOIN obligations o ON o.id=t.obligation_id JOIN dues d ON d.id=o.due_id WHERE t.id=?1 AND t.status='PENDING'`,
  `INSERT INTO receipts(code,payment_id,snapshot) SELECT ?4,p.id,json_object('name',u.full_name,'matric',u.matric,'department',dp.name,'due',COALESCE(t.legacy_due,d.name),'session',COALESCE(t.legacy_session,s.label),'amountKobo',p.due_kobo,'paidAt',t.paid_on)
   FROM payments p JOIN teller_requests t ON t.obligation_id=p.obligation_id AND t.id=?1 JOIN obligations o ON o.id=p.obligation_id JOIN users u ON u.id=o.user_id LEFT JOIN departments dp ON dp.id=u.department_id JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id WHERE p.reference=?2`,
  `UPDATE teller_requests SET status='APPROVED', reviewed_by=?3 WHERE id=?1 AND status='PENDING'`,
];
