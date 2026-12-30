// One rule for dues, due edits, payout accounts and retirement:
// another officer, then the departmental president (departmental items only), then the faculty president.
export type Actor = { id: number; role: string; department_id: number | null; department_ids?: number[] };
export type Item = { department_id: number | null; department_ids?: number[]; proposed_by: number };
export const FIRST_STAGE = 'PENDING_OFFICER';
const ids = (item: Item) => item.department_ids?.length ? item.department_ids : item.department_id === null ? [] : [item.department_id];
const actorIds = (actor: Actor) => actor.department_ids?.length ? actor.department_ids : actor.department_id === null ? [] : [actor.department_id];
const overlaps = (a: number[], b: number[]) => a.some((id) => b.includes(id));
export function nextStatus(stage: string, actor: Actor, item: Item, approve: boolean): string | null {
  if (actor.id === item.proposed_by) return null; // nobody decides their own request
  const officer = actor.role === 'TREASURER' || actor.role === 'FIN_SECRETARY';
  const mine = actorIds(actor), target = ids(item);
  const inScope = mine.length === 0 ? target.length === 0 : overlaps(mine, target);
  const allowed = stage === 'PENDING_OFFICER' ? officer && inScope
    : stage === 'PENDING_DEPT' ? actor.role === 'DEPT_PRESIDENT' && overlaps(mine, target)
    : stage === 'PENDING_FACULTY' && actor.role === 'FACULTY_PRESIDENT';
  if (!allowed) return null;
  if (!approve) return 'REJECTED';
  if (stage === 'PENDING_OFFICER') return target.length ? 'PENDING_DEPT' : 'PENDING_FACULTY';
  return stage === 'PENDING_DEPT' ? 'PENDING_FACULTY' : 'ACTIVE';
}
export const APPROVERS = ['TREASURER', 'FIN_SECRETARY', 'DEPT_PRESIDENT', 'FACULTY_PRESIDENT'];
