import { describe, expect, it } from 'bun:test';
import { findPaymentsEnvProblems } from './validate-env-payments.js';

const daraja = {
  PAYMENTS_PROVIDER: 'daraja', MPESA_ENV: 'sandbox', MPESA_CONSUMER_KEY: 'k', MPESA_CONSUMER_SECRET: 's',
  MPESA_SHORTCODE: '174379', MPESA_PASSKEY: 'p', MPESA_TRANSACTION_TYPE: 'CustomerBuyGoodsOnline',
  MPESA_CALLBACK_BASE_URL: 'https://api.example.com', MPESA_CALLBACK_SECRET: 'x'.repeat(32),
};

describe('findPaymentsEnvProblems', () => {
  it('is silent in development and when nothing is configured', () => {
    expect(findPaymentsEnvProblems({ NODE_ENV: 'development', PAYMENTS_PROVIDER: 'nonsense' })).toEqual([]);
    expect(findPaymentsEnvProblems({ NODE_ENV: 'production' })).toEqual([]);
    expect(findPaymentsEnvProblems({ NODE_ENV: 'staging', PAYMENTS_PROVIDER: 'fake' })).toEqual([]);
  });

  it('refuses the fake provider and unknown providers in production', () => {
    expect(findPaymentsEnvProblems({ NODE_ENV: 'production', PAYMENTS_PROVIDER: 'fake' })).toHaveLength(1);
    expect(findPaymentsEnvProblems({ NODE_ENV: 'staging', PAYMENTS_PROVIDER: 'mpesa' })).toHaveLength(1);
  });

  it('needs every M-Pesa name and a long callback secret for daraja', () => {
    expect(findPaymentsEnvProblems({ NODE_ENV: 'staging', ...daraja })).toEqual([]);
    expect(findPaymentsEnvProblems({ NODE_ENV: 'production', ...daraja, MPESA_PASSKEY: '', MPESA_CALLBACK_SECRET: 'short' })).toEqual([
      'MPESA_PASSKEY', 'MPESA_CALLBACK_SECRET (32 or more characters)',
    ]);
  });

  it('needs daraja in production once the pass or assisted search is switched on', () => {
    expect(findPaymentsEnvProblems({ NODE_ENV: 'production', PASS_REQUIRED: '1' })).toHaveLength(1);
    expect(findPaymentsEnvProblems({ NODE_ENV: 'production', ASSISTED_SEARCH_ENABLED: 'true' })).toHaveLength(1);
    expect(findPaymentsEnvProblems({ NODE_ENV: 'production', PASS_REQUIRED: '1', ...daraja })).toEqual([]);
    expect(findPaymentsEnvProblems({ NODE_ENV: 'staging', PASS_REQUIRED: '1' })).toEqual([]);
  });
});
