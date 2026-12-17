import { building, formatEat, reasonLine, str, type Payload, type Template } from './template-kit.js';

/**
 * Notification templates of viewing queue, vacancy alerts, reviews and advertising: N-50 vacancy alert,
 * N-51 review notice, N-52 ads ending (Admins), N-53 viewing booking and queue; N-54 to N-69 spare (en and sw).
 * Payloads hold ids and public names only. NEEDS NATIVE REVIEW for the Kiswahili strings, like templates.ts.
 */

const list = (v: unknown): Payload[] => (Array.isArray(v) ? (v as Payload[]) : []);
const money = (u: Payload): string => (typeof u.rentAmount === 'number' ? `${u.currencyCode ?? ''} ${u.rentAmount.toLocaleString('en-US')}`.trim() : '');

// N-50 payload: { units: [{ spaceTypeName, buildingName, areaName?, rentAmount?, currencyCode? }], manageUrl?, unsubscribe?: [{ alertId, url }] }
const vacancyAlert: Template = (p, lang) => {
  const units = list(p.units);
  const sw = lang === 'sw';
  const title = sw
    ? units.length === 1 ? 'Nafasi mpya inapatikana kulingana na tahadhari yako' : `Nafasi ${units.length} mpya zinapatikana kulingana na tahadhari zako`
    : units.length === 1 ? 'A new vacancy matches your alert' : `${units.length} new vacancies match your alerts`;
  const lines = units.slice(0, 10).map((u) => {
    const where = `${str(u.spaceTypeName) ?? (sw ? 'nafasi' : 'a space')} ${sw ? 'katika' : 'at'} ${building(u, lang)}${str(u.areaName) ? `, ${str(u.areaName)}` : ''}`;
    return `- ${where}${money(u) ? ` (${money(u)})` : ''}`;
  });
  const footer: string[] = [];
  const manage = str(p.manageUrl);
  if (manage) footer.push(sw ? `Dhibiti tahadhari zako: ${manage}` : `Manage your alerts: ${manage}`);
  for (const link of list(p.unsubscribe)) {
    const url = str(link.url);
    if (url) footer.push(sw ? `Acha tahadhari hii: ${url}` : `Stop this alert: ${url}`);
  }
  return { title, body: [title + '.', ...lines, ...footer].join('\n') };
};

// N-51 payload: { kind: 'hidden' | 'restored', buildingName, reason? }
const reviewNotice: Template = (p, lang) => {
  const b = building(p, lang);
  const restored = p.kind === 'restored';
  const title =
    lang === 'sw'
      ? restored ? `Maoni yako kuhusu ${b} yamerudishwa` : `Maoni yako kuhusu ${b} yamefichwa`
      : restored ? `Your review of ${b} was restored` : `Your review of ${b} was hidden`;
  return { title, body: `${title}.${restored ? '' : reasonLine(p, lang)}` };
};

// N-52 payload: { subject: 'campaign' | 'placement' | 'provider', name, endsOn }  (to Admins)
const adsEnding: Template = (p, lang) => {
  const name = str(p.name) ?? '-';
  const on = str(p.endsOn) ?? '';
  const sw = lang === 'sw';
  const kind =
    p.subject === 'campaign' ? (sw ? 'Tangazo' : 'Banner campaign') : p.subject === 'provider' ? (sw ? 'Mtoa huduma' : 'Service provider') : sw ? 'Uwekaji maalum' : 'Featured placement';
  const title = sw ? `${kind}: ${name} linaisha ${on}` : `${kind} "${name}" ends on ${on}`;
  return { title, body: `${title}.` };
};

// N-53 payload: see BookingNotice in lib/engagement-events.ts
const bookingNotice: Template = (p, lang) => {
  const sw = lang === 'sw';
  const b = building(p, lang);
  const when = formatEat(p.slotStart) ?? '';
  const space = str(p.spaceTypeName);
  const at = space ? (sw ? `${space} katika ${b}` : `${space} at ${b}`) : b;
  let title: string;
  switch (p.kind) {
    case 'reminder':
      title = sw ? `Ukumbusho: kutazama ${at} ${when}` : `Reminder: viewing of ${at} at ${when}`;
      break;
    case 'session_cancelled':
      title = sw ? `Kipindi cha kutazama ${b} kimeghairiwa` : `The viewing session at ${b} was cancelled`;
      break;
    case 'no_show':
      title = sw ? `Hukufika kutazama ${b}` : `You missed your viewing at ${b}`;
      break;
    default:
      title = sw ? `Umepanga kutazama ${at} ${when}` : `Viewing booked: ${at} at ${when}`;
  }
  return { title, body: `${title}.${p.kind === 'session_cancelled' ? reasonLine(p, lang) : ''}` };
};

export const ENGAGEMENT_TEMPLATES: Record<string, Template> = {
  'N-50': vacancyAlert,
  'N-51': reviewNotice,
  'N-52': adsEnding,
  'N-53': bookingNotice,
};
