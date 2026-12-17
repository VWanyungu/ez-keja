import express, { type RequestHandler, type Router } from 'express';
import { requireAssistedSearchEnabled } from '../../lib/feature-flags.js';
import { requireAgentType } from '../../lib/agent-guard.js';
import { created, ok } from '../../lib/respond.js';
import { requireRole, requireSession } from '../../middlewares/auth.js';
import { parseUuidParam } from '../files/schemas.js';
import * as admin from './admin-service.js';
import * as agent from './agent-service.js';
import * as hunter from './service.js';
import * as s from './schemas.js';

export interface AssistedSearchRouterDeps {
  requireAuth?: RequestHandler;
  gate?: RequestHandler;
}

/**
 * Assisted search (release 2, design 02 section 4). Every path below sits behind `requireAssistedSearchEnabled()`, applied
 * per prefix here (never at the mount, which would also 404 every other route). Paths are absolute.
 */
export function createAssistedSearchRouter(deps: AssistedSearchRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const gate = deps.gate ?? requireAssistedSearchEnabled();
  const hunterOnly = requireRole('client');
  const agentOnly = requireAgentType('agent');
  const adminOnly = requireRole('admin');
  const id = (req: express.Request, name = 'id') => parseUuidParam(req.params[name], name);

  router.use(['/assisted-searches', '/agent/assisted-searches', '/agent/assisted-capacity', '/admin/assisted-searches', '/admin/assisted-agents', '/admin/assisted-search-terms'], gate);

  // ---- hunter ----
  router.get('/assisted-searches/terms', auth, async (_req, res) => ok(res, await hunter.getTerms(), 'Assisted search terms'));
  router.post('/assisted-searches', auth, hunterOnly, async (req, res) => created(res, await hunter.createSearch(req.auth!, s.parseCreateSearchBody(req.body)), 'Search saved as a draft'));
  router.get('/assisted-searches', auth, hunterOnly, async (req, res) => ok(res, await hunter.listMine(req.auth!, s.parseListSearchesQuery(req.query)), 'Your assisted searches'));
  router.get('/assisted-searches/:id', auth, hunterOnly, async (req, res) => ok(res, await hunter.getSearch(req.auth!, id(req)), 'Assisted search'));
  router.patch('/assisted-searches/:id', auth, hunterOnly, async (req, res) => ok(res, await hunter.updateSearch(req.auth!, id(req), s.parseUpdateSearchBody(req.body)), 'Search updated'));
  router.post('/assisted-searches/:id/accept-and-pay', auth, hunterOnly, async (req, res) =>
    res.status(202).json({ status: 'success', data: await hunter.acceptAndPay(req.auth!, id(req), s.parseAcceptBody(req.body)), message: 'Check your phone to confirm the payment' }));
  router.post('/assisted-searches/:id/cancel', auth, hunterOnly, async (req, res) => ok(res, await hunter.cancelSearch(req.auth!, id(req), s.parseReasonBody(req.body)), 'Search cancelled'));
  router.post('/assisted-searches/:id/viewings/:vid/cancel', auth, hunterOnly, async (req, res) => ok(res, await hunter.cancelViewing(req.auth!, id(req), id(req, 'vid')), 'Viewing cancelled'));
  router.post('/assisted-searches/:id/dispute', auth, hunterOnly, async (req, res) => ok(res, await hunter.disputeSearch(req.auth!, id(req), s.parseReasonBody(req.body)), 'Dispute recorded'));

  // ---- agent ----
  router.get('/agent/assisted-capacity', auth, agentOnly, async (req, res) => ok(res, await agent.agentCapacity(req.auth!), 'Assisted search capacity'));
  router.get('/agent/assisted-searches', auth, agentOnly, async (req, res) => ok(res, await agent.listAgentSearches(req.auth!, s.parseListSearchesQuery(req.query)), 'Your assigned searches'));
  router.get('/agent/assisted-searches/:id', auth, agentOnly, async (req, res) => ok(res, await agent.getAgentSearch(req.auth!, id(req)), 'Assisted search'));
  router.post('/agent/assisted-searches/:id/start', auth, agentOnly, async (req, res) => ok(res, await agent.startSearch(req.auth!, id(req)), 'Search started'));
  router.post('/agent/assisted-searches/:id/candidates', auth, agentOnly, async (req, res) => created(res, await agent.addCandidate(req.auth!, id(req), s.parseCandidateBody(req.body)), 'Candidate added'));
  router.post('/agent/assisted-searches/:id/candidates/:cid/checked', auth, agentOnly, async (req, res) => ok(res, await agent.markChecked(req.auth!, id(req), id(req, 'cid'), s.parseCheckedBody(req.body).note), 'Marked as seen'));
  router.post('/agent/assisted-searches/:id/candidates/:cid/share', auth, agentOnly, async (req, res) => ok(res, await agent.shareCandidate(req.auth!, id(req), id(req, 'cid')), 'Candidate shared'));
  router.post('/agent/assisted-searches/:id/candidates/:cid/landlord-permission', auth, agentOnly, async (req, res) => ok(res, await agent.setLandlordPermission(req.auth!, id(req), id(req, 'cid'), s.parsePermissionBody(req.body)), 'Permission recorded'));
  router.post('/agent/assisted-searches/:id/candidates/:cid/promote', auth, agentOnly, async (req, res) => ok(res, await agent.promoteCandidate(req.auth!, id(req), id(req, 'cid'), s.parsePromoteBody(req.body).buildingId), 'Unit listed'));
  router.post('/agent/assisted-searches/:id/viewings', auth, agentOnly, async (req, res) => created(res, await agent.scheduleViewing(req.auth!, id(req), s.parseViewingBody(req.body)), 'Viewing arranged'));
  router.patch('/agent/assisted-searches/:id/viewings/:vid', auth, agentOnly, async (req, res) => ok(res, await agent.patchViewing(req.auth!, id(req), id(req, 'vid'), s.parseViewingPatchBody(req.body)), 'Viewing updated'));
  router.post('/agent/assisted-searches/:id/time', auth, agentOnly, async (req, res) => created(res, await agent.logTime(req.auth!, id(req), s.parseTimeBody(req.body)), 'Time logged'));
  router.post('/agent/assisted-searches/:id/outcome', auth, agentOnly, async (req, res) => ok(res, await agent.recordOutcome(req.auth!, id(req), s.parseOutcomeBody(req.body)), 'Outcome recorded'));

  // ---- admin ----
  router.get('/admin/assisted-searches/report', auth, adminOnly, async (_req, res) => ok(res, await admin.report(), 'Assisted search report'));
  router.get('/admin/assisted-searches/orphan-payments', auth, adminOnly, async (_req, res) => ok(res, await admin.listOrphanPayments(), 'Payments without a search'));
  router.get('/admin/assisted-searches', auth, adminOnly, async (req, res) => ok(res, await admin.listAdminSearches(s.parseListSearchesQuery(req.query)), 'Assisted searches'));
  router.get('/admin/assisted-searches/:id', auth, adminOnly, async (req, res) => ok(res, await admin.getAdminSearch(id(req)), 'Assisted search'));
  router.post('/admin/assisted-searches/:id/assign', auth, adminOnly, async (req, res) => ok(res, await admin.assignSearch(req.auth!, id(req), s.parseAssignBody(req.body)), 'Agent assigned'));
  router.post('/admin/assisted-searches/:id/refund', auth, adminOnly, async (req, res) => ok(res, await admin.refundSearch(req.auth!, id(req), s.parseRefundBody(req.body)), 'Refund recorded'));
  router.post('/admin/assisted-searches/:id/reject-outcome', auth, adminOnly, async (req, res) => ok(res, await admin.rejectOutcome(req.auth!, id(req), s.parseRejectOutcomeBody(req.body).reason), 'Outcome rejected'));
  router.post('/admin/assisted-searches/:id/cancel', auth, adminOnly, async (req, res) => ok(res, await admin.adminCancel(req.auth!, id(req), s.parseAdminCancelBody(req.body)), 'Search cancelled'));
  router.get('/admin/assisted-agents', auth, adminOnly, async (_req, res) => ok(res, await admin.listAssistedAgents(), 'Assisted search agents'));
  router.get('/admin/assisted-agents/:userId', auth, adminOnly, async (req, res) => ok(res, await admin.getAssistedAgent(id(req, 'userId')), 'Assisted search agent'));
  router.put('/admin/assisted-agents/:userId', auth, adminOnly, async (req, res) => ok(res, await admin.putAssistedAgent(req.auth!, id(req, 'userId'), s.parseCapacityBody(req.body)), 'Capacity saved'));
  router.get('/admin/assisted-search-terms', auth, adminOnly, async (_req, res) => ok(res, await admin.listTerms(), 'Assisted search terms'));
  router.post('/admin/assisted-search-terms', auth, adminOnly, async (req, res) => created(res, await admin.publishTerms(req.auth!, s.parseTermsBody(req.body)), 'Terms published'));

  return router;
}

export default createAssistedSearchRouter();
