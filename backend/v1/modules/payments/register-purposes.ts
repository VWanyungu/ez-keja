import { registerAssistedSearchPurpose } from '../assisted-search/payment-handler.js';
import { registerPassPurpose } from '../passes/payment-handler.js';

/**
 * Closed list (release 2 foundation): every charge purpose registers here, so the handlers exist in EVERY
 * process that can settle a charge, not only the API. Call `registerAllPurposes()` once at start-up from
 * the payments routes (callback and lazy query), from jobs/settle-payments.ts, and from any test that
 * settles a charge. Registering twice is harmless (the registry replaces).
 */
export function registerAllPurposes(): void {
  registerPassPurpose();
  registerAssistedSearchPurpose();
}
