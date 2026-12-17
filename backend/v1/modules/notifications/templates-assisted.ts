import { formatEat, reasonLine, str, type Lang, type Payload, type RenderedNotification, type Template } from './template-kit.js';

/**
 * Notification templates of assisted search, earnings, visits and tips (codes N-30 to N-36, N-40, N-41, N-43, N-44; N-34, N-37 to
 * N-39, N-42 and N-45 to N-49 are spare), en and sw. Payloads hold ids, names and amounts only (design 02 section 6).
 *
 * NEEDS NATIVE REVIEW: the Kiswahili was written without a native speaker, like the rest of templates.ts.
 */
type Pair = readonly [en: string, sw: string];
type Kinds = Record<string, (p: Payload, lang: Lang) => { title: Pair; body?: Pair }>;

const pick = (pair: Pair, lang: Lang): string => pair[lang === 'sw' ? 1 : 0];

const kes = (n: unknown): string => (typeof n === 'number' && Number.isFinite(n) ? `KES ${n.toLocaleString('en-US')}` : 'KES');
const when = (iso: unknown): string => formatEat(iso) ?? '';
const nameOr = (v: unknown, en: string, sw: string, lang: Lang): string => str(v) ?? (lang === 'sw' ? sw : en);

/** One template per event code; the payload's `kind` picks the text. An unknown kind gets a plain fallback, never a raw key. */
const byKind =
  (kinds: Kinds, fallback: Pair): Template =>
  (p, lang) => {
    const entry = typeof p.kind === 'string' ? kinds[p.kind] : undefined;
    const { title, body } = entry ? entry(p, lang) : { title: fallback };
    const t = pick(title, lang);
    const rendered: RenderedNotification = { title: t, body: body ? pick(body, lang) : `${t}.` };
    return rendered;
  };

const verified = (p: Payload): Pair => (p.azkejaVerified === true ? ['Azkeja-verified', 'Imethibitishwa na Azkeja'] : ['Not Azkeja-verified', 'Haijathibitishwa na Azkeja']);

const N30 = byKind(
  {
    paid: (p, l) => ({
      title: ['We received your payment: your assisted search is open', 'Tumepokea malipo yako: utafutaji wako umeanza'],
      body: [
        `We received ${kes(p.amountKes)} for your search in ${nameOr(p.areaName, 'your area', 'eneo lako', l)}. An Azkeja agent will be assigned soon and you will be told who. If the agent finds nothing you get part of the fee back, as in the terms you accepted; if you cancel before the agent starts you get all of it back.`,
        `Tumepokea ${kes(p.amountKes)} kwa utafutaji wako katika ${nameOr(p.areaName, 'your area', 'eneo lako', l)}. Wakala wa Azkeja atapangiwa hivi karibuni na utaambiwa ni nani. Wakala asipopata kitu utarudishiwa sehemu ya ada, kama ilivyo kwenye masharti uliyokubali; ukighairi kabla wakala hajaanza utarudishiwa yote.`,
      ],
    }),
    payment_expired: () => ({
      title: ['Your assisted search payment did not go through', 'Malipo ya utafutaji wako hayakukamilika'],
      body: [
        'The payment was not completed, so we released your search and you can start again. If money left your account, tell us and we will refund it.',
        'Malipo hayakukamilika, kwa hiyo tumeachilia utafutaji wako na unaweza kuanza tena. Ikiwa pesa ziliondoka kwenye akaunti yako, tuambie tutakurudishia.',
      ],
    }),
  },
  ['Update on your assisted search', 'Taarifa kuhusu utafutaji wako'],
);

const N31 = byKind(
  {
    assigned: (p, l) => ({
      title: [`${nameOr(p.agentName, 'An agent', 'Wakala', l)} is searching for your home`, `${nameOr(p.agentName, 'An agent', 'Wakala', l)} anakutafutia makazi`],
      body: [
        `${nameOr(p.agentName, 'An agent', 'Wakala', l)} has been assigned to your search${when(p.dueAt) ? ` and has until ${when(p.dueAt)}` : ''}.`,
        `${nameOr(p.agentName, 'An agent', 'Wakala', l)} amepangiwa utafutaji wako${when(p.dueAt) ? ` na ana muda hadi ${when(p.dueAt)}` : ''}.`,
      ],
    }),
    reassigned: (p, l) => ({
      title: ['Your search has a new agent', 'Utafutaji wako una wakala mpya'],
      body: [
        `${nameOr(p.agentName, 'A new agent', 'Wakala mpya', l)} now handles your search. Your end date is unchanged${when(p.dueAt) ? `: ${when(p.dueAt)}` : ''}.`,
        `${nameOr(p.agentName, 'A new agent', 'Wakala mpya', l)} sasa anashughulikia utafutaji wako. Tarehe ya mwisho haijabadilika${when(p.dueAt) ? `: ${when(p.dueAt)}` : ''}.`,
      ],
    }),
  },
  ['Your search was assigned', 'Utafutaji wako umepangiwa'],
);

const N32 = byKind(
  {
    candidate_shared: (p, l) => ({
      title: [`Your agent shared a place: ${nameOr(p.title, 'a unit', 'nyumba', l)}`, `Wakala wako ameshiriki nyumba: ${nameOr(p.title, 'a unit', 'nyumba', l)}`],
      body: [`${nameOr(p.title, 'A unit', 'Nyumba', l)} is ${pick(verified(p), 'en')}. Open your search to see the details.`, `${nameOr(p.title, 'A unit', 'Nyumba', l)}: ${pick(verified(p), 'sw')}. Fungua utafutaji wako kuona maelezo.`],
    }),
    viewing_scheduled: (p) => ({
      title: [`A viewing was arranged${when(p.scheduledFor) ? ` for ${when(p.scheduledFor)}` : ''}`, `Ziara ya kutazama imepangwa${when(p.scheduledFor) ? ` kwa ${when(p.scheduledFor)}` : ''}`],
    }),
    viewing_changed: (p) =>
      p.cancelled === true
        ? { title: ['A viewing was cancelled by your agent', 'Ziara ya kutazama imeghairiwa na wakala wako'] }
        : { title: [`A viewing time changed${when(p.scheduledFor) ? `: ${when(p.scheduledFor)}` : ''}`, `Muda wa ziara umebadilika${when(p.scheduledFor) ? `: ${when(p.scheduledFor)}` : ''}`] },
  },
  ['Update on your viewings', 'Taarifa kuhusu ziara zako'],
);

const N33 = byKind(
  {
    completed: () => ({
      title: ['Your assisted search is complete', 'Utafutaji wako umekamilika'],
      body: [
        'Your agent closed the search with places shared for you. If something is wrong you can dispute it from your search page within a few days.',
        'Wakala wako amefunga utafutaji na kukushirikisha nyumba. Ikiwa kuna tatizo unaweza kupinga kupitia ukurasa wa utafutaji ndani ya siku chache.',
      ],
    }),
    nothing_found: (p) => ({
      title: [`Nothing found: ${kes(p.refundKes)} is being refunded`, `Hakuna kilichopatikana: ${kes(p.refundKes)} inarudishwa`],
      body: [
        `Your agent found nothing that matched. ${kes(p.refundKes)} will be refunded to your M-Pesa and ${kes(p.retainedKes)} is kept, as agreed.`,
        `Wakala wako hakupata kitu kinachofaa. ${kes(p.refundKes)} itarudishwa kwenye M-Pesa yako na ${kes(p.retainedKes)} inabaki, kama ilivyokubaliwa.`,
      ],
    }),
    refunded: (p) => ({
      title: [`A refund of ${kes(p.refundKes)} was recorded`, `Marejesho ya ${kes(p.refundKes)} yamerekodiwa`],
      body: [`A refund of ${kes(p.refundKes)} was recorded for your search and will be sent to your M-Pesa.`, `Marejesho ya ${kes(p.refundKes)} yamerekodiwa na yatatumwa kwenye M-Pesa yako.`],
    }),
    cancelled: (p, l) => ({
      title: ['Your assisted search was cancelled', 'Utafutaji wako umeghairiwa'],
      body: [
        `Your search was cancelled.${typeof p.refundKes === 'number' ? ` ${kes(p.refundKes)} will be refunded to your M-Pesa.` : ''}${reasonLine(p, l)}`,
        `Utafutaji wako umeghairiwa.${typeof p.refundKes === 'number' ? ` ${kes(p.refundKes)} itarudishwa kwenye M-Pesa yako.` : ''}${reasonLine(p, l)}`,
      ],
    }),
  },
  ['Update on your assisted search', 'Taarifa kuhusu utafutaji wako'],
);

const N35 = byKind(
  {
    assigned: (p, l) => ({
      title: ['A search was assigned to you', 'Umepangiwa utafutaji'],
      body: [
        `A new assisted search in ${nameOr(p.areaName, 'an area', 'eneo', l)} is yours${when(p.dueAt) ? ` until ${when(p.dueAt)}` : ''}. Open it to see the requirements.`,
        `Umepangiwa utafutaji mpya katika ${nameOr(p.areaName, 'an area', 'eneo', l)}${when(p.dueAt) ? ` hadi ${when(p.dueAt)}` : ''}. Ufungue kuona mahitaji.`,
      ],
    }),
    reassigned: () => ({ title: ['A search was reassigned to you', 'Umepangiwa utafutaji uliokuwa wa mwingine'] }),
    unassigned: () => ({ title: ['A search was taken off you', 'Utafutaji umeondolewa kwako'] }),
    outcome_rejected: (p, l) => ({
      title: ['Your outcome was not accepted: keep searching', 'Matokeo yako hayakukubaliwa: endelea kutafuta'],
      body: [`Admin sent the search back to you.${reasonLine(p, l)}`, `Msimamizi amekurudishia utafutaji.${reasonLine(p, l)}`],
    }),
    search_cancelled: () => ({ title: ['A search you were working on was cancelled', 'Utafutaji uliokuwa ukiufanyia kazi umeghairiwa'] }),
    viewing_cancelled: () => ({ title: ['The hunter cancelled a viewing', 'Mtafutaji amefuta ziara ya kutazama'] }),
  },
  ['Update on an assisted search', 'Taarifa kuhusu utafutaji'],
);

const N36 = byKind(
  {
    paid_unassigned: (p, l) => ({
      title: ['A paid assisted search needs an agent', 'Utafutaji uliolipiwa unahitaji wakala'],
      body: [`A search in ${nameOr(p.areaName, 'an area', 'eneo', l)} is paid and waiting to be assigned.`, `Utafutaji katika ${nameOr(p.areaName, 'an area', 'eneo', l)} umelipiwa na unasubiri kupangiwa wakala.`],
    }),
    unassigned_24h: () => ({ title: ['A paid search has had no agent for 24 hours', 'Utafutaji uliolipiwa haujapata wakala kwa saa 24'] }),
    refund_pending: () => ({ title: ['An agent reports nothing found: review for a refund', 'Wakala anaripoti hakuna kilichopatikana: kagua kwa marejesho'] }),
    dispute: (p, l) => ({
      title: ['A hunter disputed a completed search', 'Mtafutaji amepinga utafutaji uliokamilika'],
      body: [`A completed search was disputed.${reasonLine(p, l)}`, `Utafutaji uliokamilika umepingwa.${reasonLine(p, l)}`],
    }),
    orphan_payment: (p) => ({
      title: [`A payment of ${kes(p.amountKes)} has no matching search`, `Malipo ya ${kes(p.amountKes)} hayana utafutaji unaolingana`],
      body: [
        'A payment arrived for a search that was cancelled or already paid. Refund it by hand from the Admin payments list.',
        'Malipo yamefika kwa utafutaji uliofutwa au uliokwisha lipiwa. Yarudishe kwa mkono kutoka orodha ya malipo ya Msimamizi.',
      ],
    }),
    overdue: () => ({ title: ['An assisted search is past its end date', 'Utafutaji umepita tarehe yake ya mwisho'] }),
  },
  ['Assisted search needs attention', 'Utafutaji unahitaji uangalizi'],
);

const earningLabel: Record<string, Pair> = {
  weekly_verification: ['a weekly visit', 'ziara ya kila wiki'],
  building_approved: ['an approved building', 'jengo lililoidhinishwa'],
  assisted_search: ['an assisted search', 'utafutaji wa msaada'],
  caretaker_vacancy_report: ['a confirmed vacancy report', 'ripoti ya nafasi iliyothibitishwa'],
};

const N40 = byKind(
  {
    earning: (p, l) => {
      const what = earningLabel[String(p.earningKind)] ?? (['work', 'kazi'] as Pair);
      return { title: [`You earned ${kes(p.amountKes)}`, `Umepata ${kes(p.amountKes)}`], body: [`${kes(p.amountKes)} was added to your earnings for ${pick(what, 'en')}.`, `${kes(p.amountKes)} imeongezwa kwenye mapato yako kwa ${pick(what, 'sw')}.`] };
    },
    reversal: (p, l) => ({
      title: [`${kes(p.amountKes)} was taken off your earnings`, `${kes(p.amountKes)} imeondolewa kwenye mapato yako`],
      body: [`An earning of ${kes(p.amountKes)} was reversed.${reasonLine(p, l)}`, `Mapato ya ${kes(p.amountKes)} yamerudishwa nyuma.${reasonLine(p, l)}`],
    }),
    adjustment: (p, l) => ({
      title: [`Your earnings were adjusted by ${kes(Math.abs(Number(p.amountKes)))}`, `Mapato yako yamerekebishwa kwa ${kes(Math.abs(Number(p.amountKes)))}`],
      body: [`An Admin ${Number(p.amountKes) < 0 ? 'took off' : 'added'} ${kes(Math.abs(Number(p.amountKes)))}.${reasonLine(p, l)}`, `Msimamizi ${Number(p.amountKes) < 0 ? 'ameondoa' : 'ameongeza'} ${kes(Math.abs(Number(p.amountKes)))}.${reasonLine(p, l)}`],
    }),
    payout_recorded: (p) => ({
      title: [`A payout of ${kes(p.amountKes)} was recorded`, `Malipo ya ${kes(p.amountKes)} yamerekodiwa`],
      body: [`Admin recorded an M-Pesa payment of ${kes(p.amountKes)} to you. Check your earnings page.`, `Msimamizi amerekodi malipo ya M-Pesa ya ${kes(p.amountKes)} kwako. Angalia ukurasa wa mapato.`],
    }),
  },
  ['Update on your earnings', 'Taarifa kuhusu mapato yako'],
);

const N41: Template = (p, lang) => {
  const items = Array.isArray(p.buildings) ? (p.buildings as Payload[]) : [];
  const count = typeof p.count === 'number' ? p.count : items.length;
  const list = items.slice(0, 10).map((b) => `- ${str(b.name) ?? (lang === 'sw' ? 'jengo' : 'a building')}`).join('\n');
  return lang === 'sw'
    ? { title: 'Una majengo ya kutembelea', body: `Majengo ${count} yanahitaji ziara ya kila wiki.${list ? `\n${list}` : ''}` }
    : { title: 'Buildings are due a visit', body: `${count} building${count === 1 ? ' is' : 's are'} due a weekly visit.${list ? `\n${list}` : ''}` };
};

const N43 = byKind(
  {
    report_confirmed: (p, l) => ({
      title: ['Your vacancy report was confirmed', 'Ripoti yako ya nafasi imethibitishwa'],
      body: [
        `Your report for ${nameOr(p.spaceTypeName, 'a unit', 'nafasi', l)} at ${nameOr(p.buildingName, 'a building', 'jengo', l)} was confirmed${p.rewarded === true ? ` and ${kes(p.amountKes)} was added to your earnings` : ''}.`,
        `Ripoti yako kuhusu ${nameOr(p.spaceTypeName, 'a unit', 'nafasi', l)} katika ${nameOr(p.buildingName, 'a building', 'jengo', l)} imethibitishwa${p.rewarded === true ? ` na ${kes(p.amountKes)} imeongezwa kwenye mapato yako` : ''}.`,
      ],
    }),
    report_rejected: (p, l) => ({
      title: ['Your vacancy report was not accepted', 'Ripoti yako ya nafasi haikukubaliwa'],
      body: [`An agent did not confirm your report.${reasonLine(p, l)}`, `Wakala hakuthibitisha ripoti yako.${reasonLine(p, l)}`],
    }),
  },
  ['Update on your vacancy report', 'Taarifa kuhusu ripoti yako ya nafasi'],
);

const N44 = byKind(
  {
    reward_recorded: (p, l) => ({
      title: [`A caretaker was rewarded ${kes(p.amountKes)} for a vacancy report`, `Mlinzi amepewa ${kes(p.amountKes)} kwa ripoti ya nafasi`],
      body: [
        `Your caretaker reported a vacancy at ${nameOr(p.buildingName, 'your building', 'jengo lako', l)} and an agent confirmed it. As you agreed, the caretaker earned ${kes(p.amountKes)}.`,
        `Mlinzi wako aliripoti nafasi katika ${nameOr(p.buildingName, 'your building', 'jengo lako', l)} na wakala amethibitisha. Kama ulivyokubali, mlinzi amepata ${kes(p.amountKes)}.`,
      ],
    }),
  },
  ['Caretaker reward recorded', 'Zawadi ya mlinzi imerekodiwa'],
);

export const ASSISTED_TEMPLATES: Record<string, Template> = {
  'N-30': N30, 'N-31': N31, 'N-32': N32, 'N-33': N33, 'N-35': N35, 'N-36': N36, 'N-40': N40, 'N-41': N41, 'N-43': N43, 'N-44': N44,
};
