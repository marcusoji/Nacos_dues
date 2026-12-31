export const SESSION_FOR_DATE = `SELECT s.id FROM academic_sessions s
  WHERE s.promoted_at IS NOT NULL
    AND date(?1)>=date(s.promoted_at)
    AND date(?1)<COALESCE((SELECT MIN(date(x.promoted_at)) FROM academic_sessions x WHERE x.promoted_at IS NOT NULL AND date(x.promoted_at)>date(s.promoted_at)),'9999-12-31')
  ORDER BY date(s.promoted_at) DESC LIMIT 1`;

export const today = () => new Date().toISOString().slice(0, 10);

/** The academic session that was active on the date the money was paid. */
export async function accountingSessionForDate(db: D1Database, date: string): Promise<number | null> {
  return (await db.prepare(SESSION_FOR_DATE).bind(date).first<{ id: number }>())?.id ?? null;
}
