import type { Knex } from 'knex';
import { appendOnly } from '../db/helpers.js';

// Release 2, design 02 section 2: database guards for the money tables.
//   T2   append-only: terms, agreements, earning entries (also pre-registered in schema-guards.integration.ts)
//   AS1  assisted_searches: the agreed requirements freeze once the search leaves draft, and only the state
//        machine's transitions are possible (design section 3), so a bug or a hand-written UPDATE cannot skip a step.
//        Account erasure may blank the free text with `SET LOCAL khunt.erasure = 'on'`.
//   EP1  earning_payouts: only voiding (once) and the erasure mask of the number may change; never deleted.
const FN = 'LANGUAGE plpgsql SET search_path = public, pg_temp';

const TRANSITIONS = [
  'draft>awaiting_payment', 'draft>cancelled',
  'awaiting_payment>paid', 'awaiting_payment>cancelled',
  'paid>assigned', 'paid>cancelled',
  'assigned>searching', 'assigned>cancelled',
  'searching>viewings_arranged', 'searching>completed', 'searching>refund_pending', 'searching>cancelled',
  'viewings_arranged>completed', 'viewings_arranged>refund_pending', 'viewings_arranged>cancelled',
  'refund_pending>refunded', 'refund_pending>searching',
  'completed>refunded',
];

export async function up(knex: Knex): Promise<void> {
  for (const table of ['assisted_search_terms', 'assisted_search_agreements', 'earning_entries']) {
    await appendOnly(knex, table);
  }

  await knex.raw(`
    CREATE FUNCTION guard_assisted_search_update() RETURNS trigger ${FN} AS $$
    BEGIN
      IF OLD.status <> 'draft'
         AND coalesce(current_setting('khunt.erasure', true), '') <> 'on'
         AND (NEW.area_id, NEW.budget_kes, NEW.space_category_id, NEW.move_in_date, NEW.notes, NEW.client_id)
             IS DISTINCT FROM (OLD.area_id, OLD.budget_kes, OLD.space_category_id, OLD.move_in_date, OLD.notes, OLD.client_id) THEN
        RAISE EXCEPTION 'the agreed requirements of an assisted search cannot change after acceptance' USING ERRCODE = 'restrict_violation';
      END IF;
      IF NEW.status <> OLD.status AND NOT (OLD.status || '>' || NEW.status) = ANY (ARRAY[${TRANSITIONS.map((t) => `'${t}'`).join(', ')}]) THEN
        RAISE EXCEPTION 'assisted search cannot go from % to %', OLD.status, NEW.status USING ERRCODE = 'restrict_violation';
      END IF;
      RETURN NEW;
    END $$`);
  await knex.raw(
    `CREATE TRIGGER trg_assisted_searches_guard BEFORE UPDATE ON assisted_searches FOR EACH ROW EXECUTE FUNCTION guard_assisted_search_update()`,
  );

  await knex.raw(`
    CREATE FUNCTION guard_earning_payout_update() RETURNS trigger ${FN} AS $$
    BEGIN
      IF (NEW.user_id, NEW.amount_kes, NEW.mpesa_receipt, NEW.paid_at, NEW.period_from, NEW.period_to, NEW.note, NEW.recorded_by)
         IS DISTINCT FROM (OLD.user_id, OLD.amount_kes, OLD.mpesa_receipt, OLD.paid_at, OLD.period_from, OLD.period_to, OLD.note, OLD.recorded_by)
         OR (NEW.msisdn IS DISTINCT FROM OLD.msisdn AND NEW.msisdn <> 'erased')
         OR (OLD.voided_at IS NOT NULL
             AND (NEW.voided_at, NEW.voided_by, NEW.void_reason) IS DISTINCT FROM (OLD.voided_at, OLD.voided_by, OLD.void_reason)) THEN
        RAISE EXCEPTION 'a recorded payout can only be voided, once' USING ERRCODE = 'restrict_violation';
      END IF;
      RETURN NEW;
    END $$`);
  await knex.raw(`CREATE TRIGGER trg_earning_payouts_guard BEFORE UPDATE ON earning_payouts FOR EACH ROW EXECUTE FUNCTION guard_earning_payout_update()`);
  await knex.raw(`CREATE TRIGGER trg_earning_payouts_no_delete BEFORE DELETE ON earning_payouts FOR EACH ROW EXECUTE FUNCTION forbid_mutation()`);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP TRIGGER IF EXISTS trg_earning_payouts_no_delete ON earning_payouts');
  await knex.raw('DROP TRIGGER IF EXISTS trg_earning_payouts_guard ON earning_payouts');
  await knex.raw('DROP FUNCTION IF EXISTS guard_earning_payout_update()');
  await knex.raw('DROP TRIGGER IF EXISTS trg_assisted_searches_guard ON assisted_searches');
  await knex.raw('DROP FUNCTION IF EXISTS guard_assisted_search_update()');
  for (const table of ['assisted_search_terms', 'assisted_search_agreements', 'earning_entries']) {
    await knex.raw('DROP TRIGGER IF EXISTS ?? ON ??', [`trg_${table}_no_truncate`, table]);
    await knex.raw('DROP TRIGGER IF EXISTS ?? ON ??', [`trg_${table}_no_mutation`, table]);
  }
}
