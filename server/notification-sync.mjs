import { AdminError } from './admin-auth.mjs';
import { ensureNeonSchema, neonSql } from './neon-db.mjs';
import { readJsonLimited } from './request-body.mjs';

const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};
const CRM_MILESTONES = new Set([5, 10, 25, 50, 100]);
const MAX_SYNC_ITEMS = 200;
const ID_PATTERN = /^(?:deleted:[a-f0-9-]{36}|crm:(?:5|10|25|50|100)|trial:[^\s]{1,180}|plan:[^\s]{1,180})$/;

function responseError(error, status) {
  return Response.json({ error }, { status, headers });
}


function clientError(error) {
  if (error instanceof AdminError) return responseError(error.code, error.status);
  if (error instanceof SyntaxError) return responseError('INVALID_JSON', 400);
  return responseError('NOTIFICATIONS_UNAVAILABLE', 503);
}

function serializeRows(rows) {
  const actions = [];
  const milestones = [];
  const dismissed = [];
  const seen = [];
  for (const row of rows) {
    if (row.kind === 'lead_deleted') {
      const at = new Date(row.created_at).getTime();
      if (Number.isFinite(at)) actions.push({ id: row.notification_id, type: 'deleted', at });
    } else if (row.kind === 'crm_milestone' && CRM_MILESTONES.has(Number(row.milestone))) {
      milestones.push(Number(row.milestone));
    }
    if (row.seen) seen.push(row.notification_id);
    if (row.dismissed) dismissed.push(row.notification_id);
  }
  return {
    actions: actions.sort((a, b) => b.at - a.at).slice(0, 150),
    milestones: [...new Set(milestones)],
    dismissed: [...new Set(dismissed)].slice(-150),
    seen: [...new Set(seen)].slice(-150),
  };
}

export async function readNotificationSync(claims) {
  const sql = await ensureNeonSchema(neonSql());
  const rows = await sql`SELECT notification_id, kind, milestone, created_at, seen, dismissed
    FROM sfl_user_notifications
    WHERE user_id = ${claims.sub}
    ORDER BY created_at DESC
    LIMIT 500`;
  return Response.json(serializeRows(rows), { headers });
}

export async function writeNotificationSync(request, claims) {
  try {
    const body = await readJsonLimited(request, 40_000);
    const events = Array.isArray(body?.events) ? body.events : [];
    const states = Array.isArray(body?.states) ? body.states : [];
    if ((events.length === 0 && states.length === 0)
      || events.length > MAX_SYNC_ITEMS || states.length > MAX_SYNC_ITEMS) {
      return responseError('INVALID_NOTIFICATION_SYNC', 400);
    }

    const validEvents = events.every((event) => {
      if (!event || typeof event !== 'object' || typeof event.id !== 'string' || typeof event.kind !== 'string') return false;
      if (event.kind === 'lead_deleted') return /^deleted:[a-f0-9-]{36}$/.test(event.id) && Number.isSafeInteger(event.at) && event.at > 0;
      return event.kind === 'crm_milestone'
        && CRM_MILESTONES.has(event.milestone)
        && event.id === 'crm:' + event.milestone;
    });
    const validStates = states.every((state) => state && typeof state === 'object'
      && typeof state.id === 'string' && state.id.length <= 200 && ID_PATTERN.test(state.id)
      && typeof state.seen === 'boolean' && typeof state.dismissed === 'boolean'
      && (state.seen || state.dismissed));
    if (!validEvents || !validStates) return responseError('INVALID_NOTIFICATION_SYNC', 400);

    const sql = await ensureNeonSchema(neonSql());
    if (events.length) {
      await sql`
        INSERT INTO sfl_user_notifications (user_id, notification_id, kind, milestone, created_at)
        SELECT ${claims.sub}, item.id, item.kind, item.milestone,
          COALESCE(to_timestamp(item.at / 1000.0), now())
        FROM jsonb_to_recordset(${JSON.stringify(events)}::jsonb)
          AS item(id text, kind text, milestone integer, at bigint)
        ON CONFLICT (user_id, notification_id) DO UPDATE SET
        kind = EXCLUDED.kind,
        milestone = EXCLUDED.milestone,
        created_at = LEAST(sfl_user_notifications.created_at, EXCLUDED.created_at)
      `;
    }
    if (states.length) {
      await sql`
        INSERT INTO sfl_user_notifications (user_id, notification_id, kind, seen, dismissed)
        SELECT ${claims.sub}, item.id, 'plan_state', item.seen, item.dismissed
        FROM jsonb_to_recordset(${JSON.stringify(states)}::jsonb)
          AS item(id text, seen boolean, dismissed boolean)
        ON CONFLICT (user_id, notification_id) DO UPDATE SET
          seen = sfl_user_notifications.seen OR EXCLUDED.seen,
          dismissed = sfl_user_notifications.dismissed OR EXCLUDED.dismissed
      `;
    }
    return Response.json({ saved: true }, { headers });
  } catch (error) {
    return clientError(error);
  }
}

