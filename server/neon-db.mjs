import { neon } from '@neondatabase/serverless';
import { AdminError } from './admin-auth.mjs';

let sqlClient;
let schemaReady;

export function neonSql(env = process.env) {
  if (!env.DATABASE_URL) throw new AdminError(503, 'NEON_DATABASE_NOT_CONFIGURED');
  sqlClient ||= neon(env.DATABASE_URL);
  return sqlClient;
}
export async function ensureNeonSchema(sql = neonSql()) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS sfl_workspaces (
        user_id text PRIMARY KEY,
        data jsonb NOT NULL DEFAULT '{}'::jsonb,
        version integer NOT NULL DEFAULT 1,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS sfl_admin_logs (
        id bigserial PRIMARY KEY,
        actor text NOT NULL,
        action text NOT NULL,
        outcome text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`;
      await sql`CREATE INDEX IF NOT EXISTS sfl_admin_logs_created_idx ON sfl_admin_logs (created_at DESC)`;
      await sql`CREATE TABLE IF NOT EXISTS sfl_user_feedback (
        id bigserial PRIMARY KEY,
        user_id text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('like', 'suggestion', 'bug')),
        message text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now()
      )`;
      await sql`CREATE INDEX IF NOT EXISTS sfl_user_feedback_user_created_idx ON sfl_user_feedback (user_id, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS sfl_user_feedback_created_idx ON sfl_user_feedback (created_at DESC)`;
      await sql`CREATE TABLE IF NOT EXISTS sfl_user_notifications (
        user_id text NOT NULL,
        notification_id text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('lead_deleted', 'crm_milestone', 'plan_state')),
        milestone integer,
        created_at timestamptz NOT NULL DEFAULT now(),
        seen boolean NOT NULL DEFAULT false,
        dismissed boolean NOT NULL DEFAULT false,
        PRIMARY KEY (user_id, notification_id)
      )`;
      await sql`CREATE INDEX IF NOT EXISTS sfl_user_notifications_user_created_idx ON sfl_user_notifications (user_id, created_at DESC)`;
    })().catch((error) => { schemaReady = undefined; throw error; });
  }
  await schemaReady;
  return sql;
}

