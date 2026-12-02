import { describe, expect, it } from 'vitest';
import { translate } from '@/i18n/translate';
import { createRegisterSchema, normalizePhone } from './auth';

describe('normalizePhone', () => {
  it.each([
    ['0712 345 678', '+254712345678'],
    ['0112345678', '+254112345678'],
    ['254712345678', '+254712345678'],
    ['+254 712-345-678', '+254712345678'],
    ['+255712345678', '+255712345678'],
  ])('turns %s into %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['', '12345', '0812345678', '+0712345678', 'abc'])('rejects %j', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});

describe('register schema', () => {
  const schema = createRegisterSchema((key, params) => translate('en', key, params));
  const valid = {
    displayName: ' Amina Njeri ',
    email: ' amina@example.com ',
    phone: '',
    role: 'client',
    language: 'en',
    password: 'longenough',
    consent: true,
  };

  it('accepts a complete form and trims the text fields', () => {
    const result = schema.safeParse(valid);
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ displayName: 'Amina Njeri', email: 'amina@example.com' });
  });

  it('allows the phone to be left empty', () => {
    expect(schema.safeParse({ ...valid, phone: '' }).success).toBe(true);
  });

  it.each([
    ['a bad email', { email: 'not-an-email' }, 'email'],
    ['a short password', { password: 'short' }, 'password'],
    ['a bad phone', { phone: '123' }, 'phone'],
    ['an unaccepted privacy notice', { consent: false }, 'consent'],
    ['an admin role', { role: 'admin' }, 'role'],
  ])('refuses %s', (_label, patch, field) => {
    const result = schema.safeParse({ ...valid, ...patch });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toContain(field);
  });
});
