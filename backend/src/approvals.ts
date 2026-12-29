// One rule for dues, due edits, payout accounts and retirement:
// another officer, then the departmental president (departmental items only), then the faculty president.
export type Actor = { id: number; role: string; department_id: number | null };
export type Item = { department_id: number | null; proposed_by: number };
export const FIRST_STAGE = 'PENDING_OFFICER';
export function nextStatus(stage: string, actor: Actor, item: Item, approve: boolean): string | null {
  if (actor.id === item.proposed_by) return null; // nobody decides their own request
  const officer = actor.role === 'TREASURER' || actor.role === 'FIN_SECRETARY';
  const inScope = actor.department_id === null || actor.department_id === item.department_id;
  const allowed = stage === 'PENDING_OFFICER' ? officer && inScope
    : stage === 'PENDING_DEPT' ? actor.role === 'DEPT_PRESIDENT' && actor.department_id === item.department_id
    : stage === 'PENDING_FACULTY' && actor.role === 'FACULTY_PRESIDENT';
  if (!allowed) return null;
  if (!approve) return 'REJECTED';
  if (stage === 'PENDING_OFFICER') return item.department_id === null ? 'PENDING_FACULTY' : 'PENDING_DEPT';
  return stage === 'PENDING_DEPT' ? 'PENDING_FACULTY' : 'ACTIVE';
}
export const APPROVERS = ['TREASURER', 'FIN_SECRETARY', 'DEPT_PRESIDENT', 'FACULTY_PRESIDENT'];
