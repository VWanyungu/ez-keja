import { describe, expect, it } from 'bun:test';
import type { Request } from 'express';
import { isAgentOfType, requireAgentType } from './agent-guard.js';
import type { AuthContext } from '../middlewares/auth.js';

const auth = (roles: string[], agentType: string | null) => ({ roles, profile: { agentType } }) as unknown as AuthContext;
const run = (guard: ReturnType<typeof requireAgentType>, a?: AuthContext) => {
  let err: unknown = 'not called';
  guard({ auth: a } as Request, {} as never, (e?: unknown) => { err = e; });
  return err as { status?: number; code?: string } | undefined;
};

describe('agent guard', () => {
  it('tells agents, caretakers and others apart', () => {
    expect(isAgentOfType(auth(['client', 'agent'], 'agent'), 'agent')).toBe(true);
    expect(isAgentOfType(auth(['client', 'agent'], 'caretaker'), 'agent')).toBe(false);
    expect(isAgentOfType(auth(['client'], 'agent'), 'agent')).toBe(false); // the profile type alone is not enough
    expect(isAgentOfType(auth(['admin'], null), 'agent', 'caretaker')).toBe(false);
  });
  it('lets the right type through, answers 403 to the wrong one and 401 to nobody', () => {
    expect(run(requireAgentType('agent'), auth(['agent'], 'agent'))).toBeUndefined();
    expect(run(requireAgentType('caretaker'), auth(['agent'], 'agent'))).toMatchObject({ status: 403, code: 'FORBIDDEN_AGENT_TYPE' });
    expect(run(requireAgentType('agent'), undefined)).toMatchObject({ status: 401 });
  });
});
