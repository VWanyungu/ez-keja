import { describe, expect, it } from 'vitest';
import { toPayload } from '@/schemas/ads';
import { daysLeft, endingSoon, lifecycleFor, reportToCsv } from './ads';

const NOW = new Date('2027-03-10T09:00:00');

describe('daysLeft and endingSoon', () => {
  it('counts whole days, 0 on the last day, null once past or without an end', () => {
    expect(daysLeft('2027-03-10', NOW)).toBe(0);
    expect(daysLeft('2027-03-17', NOW)).toBe(7);
    expect(daysLeft('2027-03-09', NOW)).toBeNull();
    expect(daysLeft(null, NOW)).toBeNull();
  });

  it('flags only active ads within a week of their end', () => {
    expect(endingSoon({ status: 'active', endsOn: '2027-03-15' }, NOW)).toBe(true);
    expect(endingSoon({ status: 'active', endsOn: '2027-04-30' }, NOW)).toBe(false);
    expect(endingSoon({ status: 'paused', endsOn: '2027-03-15' }, NOW)).toBe(false);
  });
});

describe('lifecycleFor', () => {
  it('offers the buttons the API accepts for each status', () => {
    expect(lifecycleFor('draft')).toEqual(['activate', 'end']);
    expect(lifecycleFor('active')).toEqual(['pause', 'end']);
    expect(lifecycleFor('paused')).toEqual(['resume', 'end']);
    expect(lifecycleFor('ended')).toEqual([]);
  });
});

describe('reportToCsv', () => {
  it('quotes commas and neutralises formula cells', () => {
    const csv = reportToCsv([{ id: '1', name: '=HYPERLINK("x"), Ltd', status: 'active', impressions: 10, clicks: 2, phoneTaps: 0, ctrPercent: null }]);
    const [header, row] = csv.split('\n');
    expect(header).toBe('id,name,status,impressions,clicks,phone_taps,ctr_percent');
    expect(row).toBe(`1,"'=HYPERLINK(""x""), Ltd",active,10,2,0,`);
  });
});

describe('toPayload', () => {
  it('drops blanks for a new ad and sends only changed fields, blanks cleared, for an edit', () => {
    const values = { advertiserName: ' Acme ', notes: '', monthlyPriceKes: '5000', billingReference: '' };
    expect(toPayload(values)).toEqual({ advertiserName: 'Acme', monthlyPriceKes: 5000 });
    expect(toPayload(values, { notes: true, billingReference: true })).toEqual({ notes: null, billingReference: null });
  });
});
