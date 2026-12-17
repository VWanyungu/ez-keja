import express, { type RequestHandler, type Router } from 'express';
import { sendCsv, toCsv } from '../../lib/csv.js';
import { created, ok } from '../../lib/respond.js';
import { requireRole, requireSession } from '../../middlewares/auth.js';
import { parseUuidParam } from '../files/schemas.js';
import { parseAdjustmentBody, parseEarningsQuery, parsePayoutBody, parseReasonBody } from './schemas.js';
import * as svc from './service.js';

export interface EarningsRouterDeps {
  requireAuth?: RequestHandler;
}

/** Earnings ledger (design 02 section 4). Not behind ASSISTED_SEARCH_ENABLED. Own data for agents and caretakers; Admin sees and records everything. */
export function createEarningsRouter(deps: EarningsRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const earners = requireRole('agent');
  const adminOnly = requireRole('admin');

  router.get('/me/earnings', auth, earners, async (req, res) => ok(res, await svc.myEarnings(req.auth!, parseEarningsQuery(req.query)), 'Your earnings'));

  router.get('/admin/earnings/summary', auth, adminOnly, async (req, res) => ok(res, await svc.summary(parseEarningsQuery(req.query)), 'Earnings summary'));
  router.get('/admin/earnings/report.csv', auth, adminOnly, async (req, res) => {
    const { users } = await svc.summary(parseEarningsQuery(req.query));
    const kinds = ['weekly_verification', 'building_approved', 'assisted_search', 'caretaker_vacancy_report', 'adjustment'];
    sendCsv(res, 'earnings-report.csv', toCsv(
      ['userId', 'name', ...kinds.map((k) => `${k}_kes`), 'earned_kes', 'reversed_kes', 'paid_kes', 'balance_kes'],
      users.map((u) => [u.userId, u.displayName, ...kinds.map((k) => (u.byKind[k] ? u.byKind[k]!.earnedKes - u.byKind[k]!.reversedKes : 0)), u.earnedKes, u.reversedKes, u.paidKes, u.balanceKes]),
    ));
  });
  router.get('/admin/earnings/users/:userId', auth, adminOnly, async (req, res) => ok(res, await svc.userLedger(parseUuidParam(req.params.userId, 'userId'), parseEarningsQuery(req.query)), 'Earnings ledger'));
  router.post('/admin/earnings/payouts', auth, adminOnly, async (req, res) => created(res, await svc.recordPayout(req.auth!, parsePayoutBody(req.body)), 'Payout recorded'));
  router.post('/admin/earnings/payouts/:id/void', auth, adminOnly, async (req, res) => ok(res, await svc.voidPayout(req.auth!, parseUuidParam(req.params.id, 'id'), parseReasonBody(req.body)), 'Payout voided'));
  router.post('/admin/earnings/entries/:id/reverse', auth, adminOnly, async (req, res) => ok(res, await svc.reverseEarning(req.auth!, parseUuidParam(req.params.id, 'id'), parseReasonBody(req.body)), 'Entry reversed'));
  router.post('/admin/earnings/adjustments', auth, adminOnly, async (req, res) => created(res, await svc.adjust(req.auth!, parseAdjustmentBody(req.body)), 'Adjustment recorded'));

  return router;
}

export default createEarningsRouter();
