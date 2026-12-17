import type { Knex } from 'knex';
import { assistedSearchPrivacyHook } from '../modules/assisted-search/privacy.js';
import { engagementPrivacyHook } from '../modules/alerts/privacy.js';
import { paymentsPrivacyHook } from '../modules/payments/privacy.js';

type Conn = Knex | Knex.Transaction;

/**
 * Release 2 extension point for personal data (erasure TX-10 and the FR-PRV-002 export), so no release 2
 * area edits `modules/data-requests/*`. Each owner fills in the hook of its own file; this list is closed.
 *   P1 modules/payments/privacy.ts        passes, charges (refuse while pending, revoke passes, mask msisdn)
 *   P2 modules/assisted-search/privacy.ts assisted searches, earnings, visits, vacancy reports
 *   P3 modules/alerts/privacy.ts          alerts, reviews, queue entries (it may import its other modules)
 * Hooks run in the order below. Payloads that must not include other people's data (NFR-PRV-02).
 */
export interface PrivacyHook {
  /** Export section name (camelCase, unique). Required when `exportSection` is set. */
  name: string;
  /** Before the completion e-mail and any lock: throw a 409 to refuse the erasure. */
  precheckErasure?(conn: Conn, userId: string): Promise<void>;
  /** Inside the erasure transaction, after the profile is anonymised and before the audit rows. */
  erase?(trx: Knex.Transaction, ctx: { userId: string; actorUserId: string }): Promise<void>;
  /** An extra section of the personal data export; return rows of this user only, no other person's data. */
  exportSection?(trx: Knex.Transaction, userId: string): Promise<unknown>;
}

export const PRIVACY_HOOKS: readonly PrivacyHook[] = [paymentsPrivacyHook, assistedSearchPrivacyHook, engagementPrivacyHook];

export async function runErasurePrechecks(conn: Conn, userId: string): Promise<void> {
  for (const hook of PRIVACY_HOOKS) await hook.precheckErasure?.(conn, userId);
}

export async function runErasureHooks(trx: Knex.Transaction, ctx: { userId: string; actorUserId: string }): Promise<void> {
  for (const hook of PRIVACY_HOOKS) await hook.erase?.(trx, ctx);
}

export const extraExportSectionNames = (): string[] => PRIVACY_HOOKS.filter((h) => h.exportSection).map((h) => h.name);

export async function extraExportSections(trx: Knex.Transaction, userId: string): Promise<Record<string, unknown>> {
  const sections: Record<string, unknown> = {};
  for (const hook of PRIVACY_HOOKS) if (hook.exportSection) sections[hook.name] = await hook.exportSection(trx, userId);
  return sections;
}
