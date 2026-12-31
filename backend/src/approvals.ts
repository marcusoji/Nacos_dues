// Approval scope: there is no second-officer stage. Any item that involves
// departments goes to the relevant departmental president first, then to the
// faculty president for final approval. A faculty-wide item goes straight to
// the faculty president.
export type Actor = { id: number; role: string; department_id: number | null; department_ids?: number[] };
export type Item = { department_id: number | null; department_ids?: number[]; proposed_by: number };
export const targetDepartments = (item: Pick<Item, 'department_id' | 'department_ids'>): number[] =>
  item.department_ids?.length ? item.department_ids : item.department_id === null ? [] : [item.department_id];
const actorDepartments = (actor: Actor): number[] =>
  actor.department_ids?.length ? actor.department_ids : actor.department_id === null ? [] : [actor.department_id];
const overlaps = (a: number[], b: number[]) => a.some((id) => b.includes(id));

/** Status immediately after a proposal. The faculty president acts without a further permission step. */
export function initialStatus(actor: Actor, item: Item): 'ACTIVE' | 'PENDING_DEPT' | 'PENDING_FACULTY' {
  if (actor.role === 'FACULTY_PRESIDENT') return 'ACTIVE';
  return targetDepartments(item).length ? 'PENDING_DEPT' : 'PENDING_FACULTY';
}

export function nextStatus(stage: string, actor: Actor, item: Item, approve: boolean): string | null {
  if (actor.id === item.proposed_by) return null; // nobody decides their own request
  const mine = actorDepartments(actor), target = targetDepartments(item);
  const allowed = stage === 'PENDING_DEPT' ? actor.role === 'DEPT_PRESIDENT' && overlaps(mine, target)
    : stage === 'PENDING_FACULTY' && actor.role === 'FACULTY_PRESIDENT';
  if (!allowed) return null;
  if (!approve) return 'REJECTED';
  return stage === 'PENDING_DEPT' ? 'PENDING_FACULTY' : 'ACTIVE';
}

export const APPROVERS = ['DEPT_PRESIDENT', 'FACULTY_PRESIDENT'];
