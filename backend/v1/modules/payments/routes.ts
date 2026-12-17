import express, { type RequestHandler, type Router } from 'express';
import { created, ok } from '../../lib/respond.js';
import { requireRole, requireSession } from '../../middlewares/auth.js';
import { keysetPage, keysetWhere, parseKeysetQuery } from '../../lib/keyset.js';
import db from '../../db/knex.js';
import { parseUuidParam } from '../files/schemas.js';
import { getChargeDetail, listCharges, paymentsSummary, requeryCharge } from './admin.js';
import { listReconciliationRuns, reconcileStatement } from './reconcile.js';
import { parseAdminChargesQuery, parsePayoutBody, parseRefundBody, parseStatementBody, parseSummaryQuery } from './schemas.js';
import { getOwnCharge, installPaymentsPort, markRefundPaidOut, recordRefund, toChargeView, type ChargeRecord } from './service.js';
import { registerAllPurposes } from './register-purposes.js';

export interface PaymentsRouterDeps {
  requireAuth?: RequestHandler;
}

/**
 * `GET /payments/charges[/:id]` for the payer (the single read queries the provider lazily, so the UI never
 * depends on cron) and `/admin/payments/*` for Admins. Importing this router installs the real PaymentsPort
 * (unless a test already installed a fake), so every other area reaches payments through `getPaymentsPort()`.
 */
export function createPaymentsRouter(deps: PaymentsRouterDeps = {}): Router {
  installPaymentsPort();
  registerAllPurposes();
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const admin = requireRole('admin');
  // The M-Pesa portal statement is plain CSV text; JSON `{ "csv": "..." }` works too (express.json runs in app.ts).
  const csvText = express.text({ type: ['text/csv', 'text/plain'], limit: '2mb' });

  router.get('/payments/charges', auth, async (req, res) => {
    const { limit, cursor } = parseKeysetQuery(req.query, 20, 50);
    const query = db('payment_charges')
      .where({ user_id: req.auth!.user.id })
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1)
      .select('*', db.raw('created_at::text AS cursor_t'));
    const where = keysetWhere('created_at', 'id', cursor);
    if (where) query.whereRaw(where[0], where[1]);
    const page = keysetPage((await query) as Array<ChargeRecord & { cursor_t: string }>, limit);
    ok(res, { items: page.items.map((c) => toChargeView(c)), nextCursor: page.nextCursor }, 'Payments');
  });

  router.get('/payments/charges/:chargeId', auth, async (req, res) => {
    ok(res, await getOwnCharge(req.auth!.user.id, parseUuidParam(req.params.chargeId, 'chargeId')), 'Payment');
  });

  router.get('/admin/payments/charges', auth, admin, async (req, res) => {
    ok(res, await listCharges(parseAdminChargesQuery(req.query)), 'Payments');
  });

  router.get('/admin/payments/summary', auth, admin, async (req, res) => {
    ok(res, await paymentsSummary(parseSummaryQuery(req.query)), 'Payments summary');
  });

  router.get('/admin/payments/charges/:chargeId', auth, admin, async (req, res) => {
    ok(res, await getChargeDetail(parseUuidParam(req.params.chargeId, 'chargeId')), 'Payment');
  });

  router.post('/admin/payments/charges/:chargeId/requery', auth, admin, async (req, res) => {
    ok(res, await requeryCharge(parseUuidParam(req.params.chargeId, 'chargeId')), 'Payment status checked');
  });

  router.post('/admin/payments/charges/:chargeId/refunds', auth, admin, async (req, res) => {
    const input = parseRefundBody(req.body);
    const refundId = await recordRefund({ chargeId: parseUuidParam(req.params.chargeId, 'chargeId'), ...input }, { actorUserId: req.auth!.user.id });
    created(res, { refundId }, 'Refund recorded. Send the money from the M-Pesa portal, then enter its reference.');
  });

  router.patch('/admin/payments/refunds/:refundId', auth, admin, async (req, res) => {
    await markRefundPaidOut(parseUuidParam(req.params.refundId, 'refundId'), req.auth!.user.id, parsePayoutBody(req.body).payoutReference);
    ok(res, null, 'Refund marked as paid out');
  });

  router.post('/admin/payments/reconciliation', auth, admin, csvText, async (req, res) => {
    created(res, await reconcileStatement(req.auth!.user.id, parseStatementBody(req.body)), 'Reconciliation finished');
  });

  router.get('/admin/payments/reconciliation', auth, admin, async (_req, res) => {
    ok(res, await listReconciliationRuns(), 'Reconciliation runs');
  });

  return router;
}

export default createPaymentsRouter();
