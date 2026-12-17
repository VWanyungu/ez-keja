import express, { type RequestHandler, type Router } from 'express';
import { requireAgentType } from '../../lib/agent-guard.js';
import { created, ok } from '../../lib/respond.js';
import { requireRole, requireSession } from '../../middlewares/auth.js';
import { parseUuidParam } from '../files/schemas.js';
import { parseConsentBody, parseDecideBody, parseListReportsQuery, parseReportBody } from './schemas.js';
import * as svc from './service.js';

export interface VacancyReportsRouterDeps {
  requireAuth?: RequestHandler;
}

/** Caretaker vacancy reports and the landlord reward consent (design 02 D9). Not behind ASSISTED_SEARCH_ENABLED. */
export function createVacancyReportsRouter(deps: VacancyReportsRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const caretakerOnly = requireAgentType('caretaker');
  const agentOnly = requireAgentType('agent');
  const adminOnly = requireRole('admin');

  router.post('/caretaker/vacancy-reports', auth, caretakerOnly, async (req, res) => created(res, await svc.submitReport(req.auth!, parseReportBody(req.body)), 'Report received'));
  router.get('/caretaker/vacancy-reports', auth, caretakerOnly, async (req, res) => ok(res, await svc.myReports(req.auth!, parseListReportsQuery(req.query)), 'Your reports'));

  router.get('/agent/vacancy-reports', auth, agentOnly, async (req, res) => ok(res, await svc.reviewQueue(parseListReportsQuery(req.query)), 'Vacancy reports to review'));
  router.post('/agent/vacancy-reports/:id/decide', auth, agentOnly, async (req, res) => ok(res, await svc.decideReport(req.auth!, parseUuidParam(req.params.id, 'id'), parseDecideBody(req.body)), 'Report decided'));
  router.post('/agent/buildings/:id/reward-consent', auth, agentOnly, async (req, res) => created(res, await svc.recordConsent(req.auth!, parseUuidParam(req.params.id, 'id'), parseConsentBody(req.body)), 'Consent recorded'));

  router.get('/admin/vacancy-reports', auth, adminOnly, async (req, res) => ok(res, await svc.adminReports(parseListReportsQuery(req.query)), 'Vacancy reports'));
  router.post('/admin/buildings/:id/reward-consent/revoke', auth, adminOnly, async (req, res) => ok(res, await svc.revokeConsent(req.auth!, parseUuidParam(req.params.id, 'id')), 'Consent revoked'));

  return router;
}

export default createVacancyReportsRouter();
