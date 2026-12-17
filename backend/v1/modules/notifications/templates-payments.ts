import { formatEat, str, type Lang, type Payload, type Template } from './template-kit.js';

/**
 * Notification templates of release 2 payments and the pass (N-20 to N-24, en and sw). NEEDS NATIVE REVIEW,
 * like the rest of the Kiswahili text. Payloads hold ids, amounts and dates only; the payer's phone never appears.
 *   N-20 pass receipt        { passId, chargeId, amountKes, receipt?, startsAt, expiresAt, extended }
 *   N-21 pass expiring       { passId, expiresAt }
 *   N-22 payment failed      { chargeId, purpose, amountKes, failureCode }
 *   N-23 refund recorded     { chargeId, refundId, amountKes, purpose }
 *   N-24 anomaly (Admins)    { kind, ... } (kinds: amount_mismatch, duplicate_receipt, success_on_failed_charge, invariants, statement)
 */
const kes = (v: unknown): string => (typeof v === 'number' && Number.isFinite(v) ? `KES ${v.toLocaleString('en-KE')}` : 'KES');
const what = (p: Payload, lang: Lang): string =>
  p.purpose === 'assisted_search' ? (lang === 'sw' ? 'utafutaji wa kusaidiwa' : 'assisted search') : lang === 'sw' ? 'Pasi ya Mtafuta Nyumba' : 'House Hunter Pass';

const FAILURE: Record<Lang, Record<string, string>> = {
  en: {
    cancelled: 'You cancelled the M-Pesa request.',
    insufficient_funds: 'Your M-Pesa balance was too low.',
    wrong_pin: 'The M-Pesa PIN was not accepted.',
    timeout: 'The M-Pesa request timed out.',
    expired: 'We did not hear back from M-Pesa in time.',
    initiation_unconfirmed: 'M-Pesa did not confirm the request.',
  },
  sw: {
    cancelled: 'Umeghairi ombi la M-Pesa.',
    insufficient_funds: 'Salio lako la M-Pesa halitosha.',
    wrong_pin: 'PIN ya M-Pesa haikukubaliwa.',
    timeout: 'Ombi la M-Pesa limechukua muda mrefu.',
    expired: 'Hatukupata jibu kutoka M-Pesa kwa wakati.',
    initiation_unconfirmed: 'M-Pesa haikuthibitisha ombi.',
  },
};

const ANOMALY: Record<Lang, Record<string, string>> = {
  en: {
    amount_mismatch: 'M-Pesa reported a different amount than the charge',
    duplicate_receipt: 'An M-Pesa receipt number was seen on two payments',
    success_on_failed_charge: 'Money arrived for a payment that was already marked failed',
    invariants: 'The daily payment check found items to review',
    statement: 'The M-Pesa statement does not match the payment ledger',
  },
  sw: {
    amount_mismatch: 'M-Pesa imeripoti kiasi tofauti na malipo yaliyoombwa',
    duplicate_receipt: 'Namba ya risiti ya M-Pesa imeonekana kwenye malipo mawili',
    success_on_failed_charge: 'Pesa zimefika kwa malipo yaliyokwisha kuwekwa kama yamefeli',
    invariants: 'Ukaguzi wa kila siku wa malipo umepata mambo ya kuangalia',
    statement: 'Taarifa ya M-Pesa hailingani na daftari la malipo',
  },
};

export const PAYMENT_TEMPLATES: Record<string, Template> = {
  'N-20': (p, lang) => {
    const ends = formatEat(p.expiresAt);
    const receipt = str(p.receipt);
    const sw = lang === 'sw';
    const title = sw ? 'Pasi yako ya Mtafuta Nyumba iko tayari' : 'Your House Hunter Pass is ready';
    const body = sw
      ? `Tumepokea ${kes(p.amountKes)}.${receipt ? ` Risiti ya M-Pesa: ${receipt}.` : ''} Pasi yako ${p.extended ? 'imeongezwa' : 'inatumika'} hadi ${ends ?? 'tarehe iliyopangwa'}.`
      : `We received ${kes(p.amountKes)}.${receipt ? ` M-Pesa receipt: ${receipt}.` : ''} Your pass ${p.extended ? 'has been extended to' : 'runs until'} ${ends ?? 'the date shown in your account'}.`;
    return { title, body };
  },

  'N-21': (p, lang) => {
    const ends = formatEat(p.expiresAt);
    return lang === 'sw'
      ? { title: 'Pasi yako inaisha ndani ya saa 24', body: `Pasi yako ya Mtafuta Nyumba inaisha ${ends ?? 'hivi karibuni'}. Ongeza muda ili uendelee kuona nafasi zilizo wazi.` }
      : { title: 'Your pass ends within 24 hours', body: `Your House Hunter Pass ends ${ends ?? 'soon'}. Extend it to keep seeing vacancies.` };
  },

  'N-22': (p, lang) => {
    const reason = FAILURE[lang][str(p.failureCode) ?? ''] ?? (lang === 'sw' ? 'Malipo hayakukamilika.' : 'The payment did not go through.');
    return lang === 'sw'
      ? { title: 'Malipo hayakukamilika', body: `Malipo ya ${what(p, lang)} (${kes(p.amountKes)}) hayakukamilika. ${reason} Hakuna kiasi kilichokatwa kwa malipo haya; unaweza kujaribu tena.` }
      : { title: 'Your payment did not go through', body: `The payment for ${what(p, lang)} (${kes(p.amountKes)}) did not complete. ${reason} Nothing was charged for it; you can try again.` };
  },

  'N-23': (p, lang) =>
    lang === 'sw'
      ? { title: 'Marejesho yamerekodiwa', body: `Tumerekodi marejesho ya ${kes(p.amountKes)} kwa ${what(p, lang)}. Tutakutumia pesa kupitia M-Pesa; huenda ikachukua muda.` }
      : { title: 'A refund was recorded', body: `We recorded a refund of ${kes(p.amountKes)} for ${what(p, lang)}. The money is sent by M-Pesa and may take a little while to arrive.` },

  'N-24': (p, lang) => {
    const kind = str(p.kind) ?? '';
    const line = ANOMALY[lang][kind] ?? (lang === 'sw' ? 'Malipo yanahitaji ukaguzi' : 'A payment needs review');
    const count = typeof p.count === 'number' ? ` (${p.count})` : '';
    return lang === 'sw'
      ? { title: 'Malipo yanahitaji ukaguzi', body: `${line}${count}. Fungua ukurasa wa malipo wa Msimamizi.` }
      : { title: 'Payments need review', body: `${line}${count}. Open the Admin payments page.` };
  },
};
