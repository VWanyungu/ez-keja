import { describe, expect, it } from 'bun:test';
import { access, buildViewer, canSee, isStaffAuth, makeViewer, requireViewerEntitlement } from './viewer.js';

const auth = (over: Record<string, unknown> = {}) => ({ user: { id: 'u1' }, roles: ['client'], profile: { agentType: null }, ...over }) as never;
const on = { PASS_REQUIRED: '1' };

describe('buildViewer', () => {
  it('a Guest is not logged in; the switch is read per call', async () => {
    expect(await buildViewer(undefined, {})).toMatchObject({ loggedIn: false, userId: null, passRequired: false });
    expect(await buildViewer(undefined, on)).toMatchObject({ loggedIn: false, passRequired: true });
  });
  it('makes no database call while the switch is off or for staff', async () => {
    const boom = (() => { throw new Error('database touched'); }) as never;
    expect(await buildViewer(auth(), {}, boom)).toMatchObject({ loggedIn: true, userId: 'u1', isStaff: false, passExpiresAt: null });
    expect(await buildViewer(auth({ roles: ['admin'] }), on, boom)).toMatchObject({ isStaff: true });
  });
  it('staff are Admins and Azkeja agents, not caretakers or landlords', () => {
    expect(isStaffAuth({ roles: ['admin'], profile: {} as never })).toBe(true);
    expect(isStaffAuth({ roles: ['agent'], profile: { agentType: 'agent' } as never })).toBe(true);
    expect(isStaffAuth({ roles: ['agent'], profile: { agentType: 'caretaker' } as never })).toBe(false);
    expect(isStaffAuth({ roles: ['landlord'], profile: {} as never })).toBe(false);
    expect(isStaffAuth({ roles: ['client'], profile: {} as never })).toBe(false);
  });
});

describe('canSee / access (switch ON)', () => {
  const noDb = (() => { throw new Error('database touched'); }) as never;
  it('the switch off grants everything, even to a Guest', async () => {
    const v = makeViewer({ passRequired: false });
    expect(await canSee(v, 'vacancies', undefined, noDb)).toBe(true);
    expect(await access(v, undefined, noDb)).toEqual({ vacancies: true, contact: true, viewing: true, lockedReason: null });
  });
  it('guest and plain client are locked, with the reason that tells the UI where to send them', async () => {
    expect(await access(makeViewer({ passRequired: true }), undefined, noDb)).toEqual({ vacancies: false, contact: false, viewing: false, lockedReason: 'login' });
    expect(await access(makeViewer({ passRequired: true, loggedIn: true, userId: 'u' }), undefined, noDb)).toEqual({ vacancies: false, contact: false, viewing: false, lockedReason: 'pass' });
  });
  it('a pass or staff unlocks everything without touching the database', async () => {
    expect((await access(makeViewer({ passRequired: true, loggedIn: true, userId: 'u', passExpiresAt: new Date() }), 'b', noDb)).lockedReason).toBeNull();
    expect(await canSee(makeViewer({ passRequired: true, loggedIn: true, userId: 'u', isStaff: true }), 'contact', 'b', noDb)).toBe(true);
  });
  it('a maintainer check is one query, only when a building is given and nothing else grants', async () => {
    let queries = 0;
    const conn = ((table: string) => {
      queries += 1;
      expect(table).toBe('building_maintainers');
      return { where: () => ({ first: async () => ({ id: 'x' }) }) };
    }) as never;
    const v = makeViewer({ passRequired: true, loggedIn: true, userId: 'u' });
    expect(await canSee(v, 'contact', undefined, conn)).toBe(false);
    expect(queries).toBe(0);
    expect(await canSee(v, 'contact', 'b1', conn)).toBe(true);
    expect(queries).toBe(1);
    expect(await canSee(makeViewer({ passRequired: true }), 'contact', 'b1', conn)).toBe(false); // a guest has no id to look up
    expect(queries).toBe(1);
  });
  it('requireViewerEntitlement: 401 for a guest, 403 PASS_REQUIRED with data for a hunter', async () => {
    await expect(requireViewerEntitlement(makeViewer({ passRequired: true }), 'contact', undefined, noDb)).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    await expect(requireViewerEntitlement(makeViewer({ passRequired: true, loggedIn: true, userId: 'u' }), 'viewing', undefined, noDb)).rejects.toMatchObject({
      status: 403,
      code: 'PASS_REQUIRED',
      data: { requirement: 'viewing', loggedIn: true },
    });
    await requireViewerEntitlement(makeViewer(), 'contact', undefined, noDb);
  });
});
