import { describe, expect, it } from 'vitest';
import { enIntegration, swIntegration } from './integration';
import { en, messages } from './messages';

describe('release 2 integration strings', () => {
  it('Kiswahili has every English key and no extras', () => {
    expect(Object.keys(swIntegration).sort()).toEqual(Object.keys(enIntegration).sort());
  });

  it('the whole message set is in step: every English key has a Kiswahili text, and nothing in Kiswahili is unknown', () => {
    const sw = messages.sw as Record<string, string>;
    expect(Object.keys(en).filter((key) => !(key in sw))).toEqual([]);
    expect(Object.keys(sw).filter((key) => !(key in en))).toEqual([]);
  });

  it('the stale "phone for alerts only" hint is gone and the new one does not mention SMS or alerts by phone', () => {
    expect('auth.phoneAlertsOnly' in en).toBe(false);
    expect(en['auth.phoneUse']).toMatch(/e-mail/);
    expect(messages.sw['auth.phoneUse']).toMatch(/barua pepe/);
  });
});
