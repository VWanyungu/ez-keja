import { isAssistedSearchEnabled, isPassRequired } from './feature-flags.js';
import { isStrictEnv, type Env } from './http-config.js';

const filled = (env: Env, name: string): boolean => (env[name] ?? '').trim() !== '';

/**
 * Payments rules of `findEnvProblems` (names only, never values). Development is permissive.
 *  - PAYMENTS_PROVIDER is unset, `fake` or `daraja`; production refuses `fake`.
 *  - `daraja` in staging or production needs every MPESA_ credential name (MPESA_PARTY_B is optional,
 *    it defaults to the shortcode) and a callback secret of at least 32 characters.
 *  - Production with PASS_REQUIRED or ASSISTED_SEARCH_ENABLED on needs `daraja`: money must be real.
 * Owner: Agent P1 (it may extend this file; validate-env.ts needs no edit).
 */
export function findPaymentsEnvProblems(env: Env = process.env): string[] {
  if (!isStrictEnv(env)) return [];
  const production = env.NODE_ENV === 'production';
  const provider = (env.PAYMENTS_PROVIDER ?? '').trim();
  const problems: string[] = [];

  if (provider !== '' && provider !== 'fake' && provider !== 'daraja') {
    problems.push('PAYMENTS_PROVIDER (fake or daraja)');
  } else if (production && provider === 'fake') {
    problems.push('PAYMENTS_PROVIDER (fake is refused in production)');
  }
  if (production && provider !== 'daraja' && (isPassRequired(env) || isAssistedSearchEnabled(env))) {
    problems.push('PAYMENTS_PROVIDER (daraja is required while PASS_REQUIRED or ASSISTED_SEARCH_ENABLED is on)');
  }
  if (provider === 'daraja') {
    for (const name of [
      'MPESA_ENV', 'MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET', 'MPESA_SHORTCODE', 'MPESA_PASSKEY',
      'MPESA_TRANSACTION_TYPE', 'MPESA_CALLBACK_BASE_URL',
    ]) {
      if (!filled(env, name)) problems.push(name);
    }
    if ((env.MPESA_CALLBACK_SECRET ?? '').trim().length < 32) problems.push('MPESA_CALLBACK_SECRET (32 or more characters)');
    if (filled(env, 'MPESA_ENV') && !['sandbox', 'production'].includes((env.MPESA_ENV ?? '').trim())) {
      problems.push('MPESA_ENV (sandbox or production)');
    }
  }
  return problems;
}
