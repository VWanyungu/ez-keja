import db from '../../db/knex.js';
import { writeAudit } from '../../lib/audit.js';
import { EVENT_RECONCILIATION_ANOMALY, notifyAdminsOnce } from '../../lib/notify.js';
import { badRequest } from '../../lib/http-error.js';
import { pendingTtlSeconds } from './service.js';

const CAP = 200;

// ---- (a) the daily invariants (jobs/reconcile-payments.ts) --------------------------------------------

export interface InvariantReport {
  succeededWithoutReceipt: string[];
  succeededPassWithoutPass: string[];
  refundsOverCharge: string[];
  pendingPastTtl: string[];
  unknownChargeEvents: number;
}

const ids = (rows: Array<{ id: string }>): string[] => rows.slice(0, CAP).map((r) => r.id);

/** Internal consistency only (design 01 section 4a): no statement needed. Writes one run row; N-24 at most once per day. */
export async function runInvariantChecks(env = process.env): Promise<{ report: InvariantReport; anomalies: number }> {
  const ttl = pendingTtlSeconds(env);
  const q = async (sql: string, bindings: unknown[] = []) => ((await db.raw(sql, bindings as never)) as { rows: Array<{ id: string }> }).rows;
  const report: InvariantReport = {
    // A receipt normally arrives with the callback; a query-settled charge may stay without one until a statement fills it.
    succeededWithoutReceipt: ids(await q(`SELECT id FROM payment_charges WHERE status = 'succeeded' AND mpesa_receipt IS NULL AND settled_at < now() - interval '24 hours' ORDER BY settled_at`)),
    // Money taken for a pass and no pass row for it (a handler that failed to run).
    succeededPassWithoutPass: ids(await q(`SELECT c.id FROM payment_charges c WHERE c.purpose = 'pass' AND c.status = 'succeeded' AND c.settled_at < now() - interval '5 minutes' AND NOT EXISTS (SELECT 1 FROM passes p WHERE p.charge_id = c.id) ORDER BY c.settled_at`)),
    refundsOverCharge: ids(await q(`SELECT c.id FROM payment_charges c JOIN payment_refunds r ON r.charge_id = c.id GROUP BY c.id, c.amount_kes HAVING sum(r.amount_kes) > c.amount_kes`)),
    pendingPastTtl: ids(await q(`SELECT id FROM payment_charges WHERE status = 'pending' AND created_at < now() - make_interval(secs => ?::int + 600) ORDER BY created_at`, [ttl])),
    unknownChargeEvents: Number(((await db('payment_events').where({ outcome: 'unknown_charge' }).whereRaw("created_at > now() - interval '24 hours'").count({ n: '*' }).first()) as { n: string }).n),
  };
  const anomalies = report.succeededWithoutReceipt.length + report.succeededPassWithoutPass.length + report.refundsOverCharge.length + report.pendingPastTtl.length + report.unknownChargeEvents;
  await db.transaction(async (trx) => {
    await trx('payment_reconciliation_runs').insert({ run_by: null, kind: 'invariants', summary: JSON.stringify({ ...report, anomalies }) });
    if (anomalies > 0) {
      const day = new Date().toISOString().slice(0, 10);
      await notifyAdminsOnce(trx, EVENT_RECONCILIATION_ANOMALY, `invariants:${day}`, {
        kind: 'invariants',
        count: anomalies,
        succeededWithoutReceipt: report.succeededWithoutReceipt.length,
        succeededPassWithoutPass: report.succeededPassWithoutPass.length,
        refundsOverCharge: report.refundsOverCharge.length,
        pendingPastTtl: report.pendingPastTtl.length,
        unknownChargeEvents: report.unknownChargeEvents,
      });
    }
  });
  return { report, anomalies };
}

// ---- (b) the M-Pesa portal statement ------------------------------------------------------------------

/** RFC 4180 reader: quoted cells, doubled quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

export interface StatementRow {
  receipt: string;
  amountKes: number;
  at: Date | null;
  party: string;
}

const pick = (header: string[], re: RegExp): number => header.findIndex((h) => re.test(h.trim()));

/**
 * Reads the credit rows of a portal statement. Column names vary between exports, so headers are matched
 * loosely: receipt ("Receipt No"), amount ("Paid In" / "Amount" / "Credit"), time ("Completion Time"), and the
 * other party / details column. Rows without a receipt or a positive amount are ignored (debits, headers, totals).
 */
export function readStatement(csv: string): StatementRow[] {
  const rows = parseCsv(csv);
  const headerAt = rows.findIndex((r) => r.some((c) => /receipt/i.test(c)));
  if (headerAt < 0) throw badRequest('The statement needs a "Receipt No" column.', { code: 'CSV_NO_RECEIPT_COLUMN' });
  const header = rows[headerAt]!;
  const iReceipt = pick(header, /receipt/i);
  const iAmount = pick(header, /paid ?in|credit|^amount/i);
  if (iAmount < 0) throw badRequest('The statement needs a "Paid In" or "Amount" column.', { code: 'CSV_NO_AMOUNT_COLUMN' });
  const iTime = pick(header, /completion|time|date/i);
  const iParty = pick(header, /other ?party|details|msisdn|phone|party/i);
  const out: StatementRow[] = [];
  for (const r of rows.slice(headerAt + 1)) {
    const receipt = (r[iReceipt] ?? '').trim();
    const amount = Number((r[iAmount] ?? '').replace(/[,\s]/g, ''));
    if (receipt === '' || !Number.isFinite(amount) || amount <= 0) continue;
    const t = iTime >= 0 ? Date.parse(`${(r[iTime] ?? '').trim().replace(' ', 'T')}${/[zZ]|[+-]\d\d:?\d\d$/.test((r[iTime] ?? '').trim()) ? '' : '+03:00'}`) : Number.NaN;
    out.push({ receipt, amountKes: Math.round(amount), at: Number.isNaN(t) ? null : new Date(t), party: iParty >= 0 ? (r[iParty] ?? '') : '' });
  }
  return out;
}

/** shortcut: the statement shows the payer's number in several shapes (full or masked "2547*****149"); compare the 9-digit tail with `*` matching any digit. */
export function samePayer(ledgerMsisdn: string, statementParty: string): boolean {
  const ledger = ledgerMsisdn.replace(/\D/g, '').slice(-9);
  if (ledger.length !== 9) return false;
  const m = /(?:254|0)?([17][\d*\s]{8,12})/.exec(statementParty.replace(/\s/g, ''));
  const tail = m?.[1]?.replace(/\s/g, '').slice(-9);
  if (!tail || tail.length !== 9) return false;
  return [...tail].every((ch, i) => ch === '*' || ch === ledger[i]);
}

export interface StatementSummary {
  missingInLedger: Array<{ receipt: string; amountKes: number }>;
  missingInStatement: Array<{ chargeId: string; receipt: string | null; amountKes: number }>;
  amountMismatch: Array<{ receipt: string; chargeId: string; statementKes: number; ledgerKes: number }>;
  anomalies: Array<{ receipt: string; reason: string }>;
  backfilled: Array<{ chargeId: string; receipt: string }>;
}

export async function reconcileStatement(adminId: string, csv: string) {
  const rows = readStatement(csv);
  const summary: StatementSummary = { missingInLedger: [], missingInStatement: [], amountMismatch: [], anomalies: [], backfilled: [] };
  const seen = new Set<string>();
  let matched = 0;
  const times = rows.map((r) => r.at?.getTime()).filter((t): t is number => t !== undefined);
  const from = times.length ? new Date(Math.min(...times)) : null;
  const to = times.length ? new Date(Math.max(...times) + 1000) : null;

  await db.transaction(async (trx) => {
    for (const row of rows) {
      if (seen.has(row.receipt)) { summary.anomalies.push({ receipt: row.receipt, reason: 'receipt appears twice in the statement' }); continue; }
      seen.add(row.receipt);
      const byReceipt = (await trx('payment_charges').where({ mpesa_receipt: row.receipt }).first('id', 'amount_kes')) as { id: string; amount_kes: number } | undefined;
      if (byReceipt) {
        if (byReceipt.amount_kes === row.amountKes) matched += 1;
        else summary.amountMismatch.push({ receipt: row.receipt, chargeId: byReceipt.id, statementKes: row.amountKes, ledgerKes: byReceipt.amount_kes });
        continue;
      }
      // No receipt on file: match a settled charge of the same amount and payer around that time.
      const candidates = ((await trx('payment_charges')
        .where({ status: 'succeeded', amount_kes: row.amountKes })
        .whereNull('mpesa_receipt')
        .modify((qb) => { if (row.at) qb.whereRaw("settled_at BETWEEN ?::timestamptz - interval '1 day' AND ?::timestamptz + interval '1 day'", [row.at.toISOString(), row.at.toISOString()]); })
        .select('id', 'msisdn', 'amount_kes')) as Array<{ id: string; msisdn: string; amount_kes: number }>).filter((c) => samePayer(c.msisdn, row.party));
      if (candidates.length === 1) {
        await trx('payment_charges').where({ id: candidates[0]!.id }).update({ mpesa_receipt: row.receipt });
        summary.backfilled.push({ chargeId: candidates[0]!.id, receipt: row.receipt });
        matched += 1;
      } else if (candidates.length > 1) summary.anomalies.push({ receipt: row.receipt, reason: `matches ${candidates.length} payments; fill the receipt by hand` });
      else summary.missingInLedger.push({ receipt: row.receipt, amountKes: row.amountKes });
    }
    if (from && to) {
      const known = [...seen];
      const missing = (await trx('payment_charges')
        .where({ status: 'succeeded' })
        .whereRaw('settled_at >= ?::timestamptz AND settled_at < ?::timestamptz', [from.toISOString(), to.toISOString()])
        .where((qb) => { qb.whereNull('mpesa_receipt'); if (known.length) qb.orWhereNotIn('mpesa_receipt', known); })
        .limit(CAP)
        .select('id', 'mpesa_receipt', 'amount_kes')) as Array<{ id: string; mpesa_receipt: string | null; amount_kes: number }>;
      const backfilledIds = new Set(summary.backfilled.map((b) => b.chargeId));
      for (const m of missing) if (!backfilledIds.has(m.id)) summary.missingInStatement.push({ chargeId: m.id, receipt: m.mpesa_receipt, amountKes: m.amount_kes });
    }
    for (const k of ['missingInLedger', 'amountMismatch', 'anomalies'] as const) summary[k] = summary[k].slice(0, CAP) as never;
    const [run] = (await trx('payment_reconciliation_runs')
      .insert({ run_by: adminId, kind: 'statement', period_from: from, period_to: to, statement_rows: rows.length, matched, summary: JSON.stringify(summary) })
      .returning('id')) as Array<{ id: string }>;
    await writeAudit(trx, { actorUserId: adminId, actorType: 'staff', action: 'payment.reconciled', objectType: 'payment_reconciliation_run', objectId: run!.id, changes: { rows: rows.length, matched, backfilled: summary.backfilled.length } });
    if (summary.missingInLedger.length + summary.amountMismatch.length + summary.missingInStatement.length > 0) {
      await notifyAdminsOnce(trx, EVENT_RECONCILIATION_ANOMALY, `statement:${run!.id}`, { kind: 'statement', count: summary.missingInLedger.length + summary.amountMismatch.length + summary.missingInStatement.length });
    }
    (summary as StatementSummary & { runId?: string }).runId = run!.id;
  });
  return { statementRows: rows.length, matched, period: { from, to }, summary };
}

export async function listReconciliationRuns(limit = 20) {
  return db('payment_reconciliation_runs').orderBy('created_at', 'desc').orderBy('id', 'desc').limit(limit).select('id', 'run_by', 'kind', 'period_from', 'period_to', 'statement_rows', 'matched', 'summary', 'created_at');
}
