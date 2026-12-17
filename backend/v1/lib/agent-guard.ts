import type { RequestHandler } from 'express';
import { forbidden, unauthorized } from './http-error.js';
import type { AgentType, AuthContext } from '../middlewares/auth.js';

/** An agent is role `agent` with agent_type `agent`; a caretaker is role `agent` with agent_type `caretaker` (design 02 section 4). */
export const isAgentOfType = (auth: Pick<AuthContext, 'roles' | 'profile'>, ...types: AgentType[]): boolean =>
  auth.roles.includes('agent') && auth.profile.agentType !== null && types.includes(auth.profile.agentType);

/** Mount after `requireSession()`. Admins are not agents: they have their own `/admin` routes. */
export const requireAgentType =
  (...types: AgentType[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth) return next(unauthorized('Authentication required', { code: 'UNAUTHORIZED' }));
    return isAgentOfType(req.auth, ...types)
      ? next()
      : next(forbidden(`This is for ${types.join(' or ')} accounts only.`, { code: 'FORBIDDEN_AGENT_TYPE' }));
  };
