CREATE UNIQUE INDEX IF NOT EXISTS dues_carried_once ON dues(session_id, replaces_due_id) WHERE replaces_due_id IS NOT NULL;
