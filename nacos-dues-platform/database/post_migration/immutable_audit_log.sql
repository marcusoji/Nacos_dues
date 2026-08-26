-- ============================================================================
-- Enforce audit_logs immutability at the DATABASE level, not just app code.
--
-- Run this once, after your first `prisma migrate dev` / `prisma migrate deploy`
-- has created the `audit_logs` table. It is intentionally kept outside the
-- Prisma migration history so Prisma never tries to "helpfully" drop it
-- during `prisma migrate reset` in dev.
--
-- Usage:
--   psql "$DATABASE_URL" -f database/post_migration/immutable_audit_log.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % is not permitted on this table', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_update
  BEFORE UPDATE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_audit_logs_no_delete ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_delete
  BEFORE DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- Defense in depth: also revoke the privileges outright for the app's
-- runtime database role. Replace `nacos_app` with your actual connection
-- role if different. Safe to skip if your DATABASE_URL role already has
-- narrow privileges managed elsewhere (e.g. Supabase's default `postgres`
-- role during development).
-- REVOKE UPDATE, DELETE ON audit_logs FROM nacos_app;
