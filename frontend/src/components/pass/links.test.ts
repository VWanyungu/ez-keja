import { describe, expect, it } from 'vitest';
import { afterLoginPath, loginPath, passPath, safeReturnTo } from './links';

describe('safeReturnTo', () => {
  it.each(['/', '/search?areaId=1', '/buildings/abc#spaces', '/pass?returnTo=%2Fx&feature=contact'])('follows the same-site path %s', (path) => {
    expect(safeReturnTo(path)).toBe(path);
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '///evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '/a\\b',
    'evil.example',
    'javascript:alert(1)',
    '',
    null,
    undefined,
  ])('refuses %j', (value) => {
    expect(safeReturnTo(value)).toBe('/');
    expect(safeReturnTo(value, '/account')).toBe('/account');
  });
});

describe('afterLoginPath', () => {
  it('goes to the safe returnTo, else home', () => {
    expect(afterLoginPath('/viewings')).toBe('/viewings');
    expect(afterLoginPath('//evil.example')).toBe('/');
    expect(afterLoginPath(null)).toBe('/');
  });

  it('never sends a signed-in visitor back to a guest-only page', () => {
    for (const path of ['/login', '/login?returnTo=%2Fpass', '/register', '/accept-invite/abc']) expect(afterLoginPath(path)).toBe('/');
    expect(afterLoginPath('/loginx')).toBe('/loginx');
  });
});

describe('loginPath and passPath', () => {
  it('encode where to come back to', () => {
    expect(loginPath('/pass?returnTo=%2Fa')).toBe('/login?returnTo=%2Fpass%3FreturnTo%3D%252Fa');
    expect(passPath('/buildings/1', 'contact')).toBe('/pass?returnTo=%2Fbuildings%2F1&feature=contact');
  });
});
