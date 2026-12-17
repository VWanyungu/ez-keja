import db from '../../db/knex.js';
import { isPassRequired } from '../../lib/entitlement.js';
import { EVENT_PASS_EXPIRING, createNotifications } from '../../lib/notify.js';
import type { Env } from '../../lib/http-config.js';

/**
 * N-21: tells a pass holder their pass ends within 24 hours. Only for the LAST pass of their chain (an extension
 * already queued means nothing is ending), once per pass (the pass id is in the payload), and not at all while the
 * switch is off. Safe to run twice: rows are claimed `FOR UPDATE SKIP LOCKED` and the dedupe check sits in the same transaction.
 */
export async function remindPassExpiry(env: Env = process.env): Promise<{ reminded: number }> {
  if (!isPassRequired(env)) return { reminded: 0 };
  return db.transaction(async (trx) => {
    const { rows } = (await trx.raw(
      `SELECT p.id, p.user_id, p.expires_at
         FROM passes p
         JOIN profiles pr ON pr.user_id = p.user_id AND pr.account_status = 'active' AND pr.erased_at IS NULL
        WHERE p.revoked_at IS NULL AND p.starts_at <= now()
          AND p.expires_at > now() AND p.expires_at <= now() + interval '24 hours'
          AND NOT EXISTS (SELECT 1 FROM passes later WHERE later.user_id = p.user_id AND later.revoked_at IS NULL AND later.expires_at > p.expires_at)
          AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = p.user_id AND n.event_code = ? AND n.payload->>'passId' = p.id::text)
        ORDER BY p.id
          FOR UPDATE OF p SKIP LOCKED`,
      [EVENT_PASS_EXPIRING],
    )) as { rows: Array<{ id: string; user_id: string; expires_at: Date }> };
    const reminded = await createNotifications(
      trx,
      rows.map((r) => ({ userId: r.user_id, eventCode: EVENT_PASS_EXPIRING, payload: { passId: r.id, expiresAt: new Date(r.expires_at).toISOString() } })),
    );
    return { reminded };
  });
}
