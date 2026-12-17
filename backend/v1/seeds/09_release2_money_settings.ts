import type { Knex } from 'knex';

// Release 2 (design 02): earning rates, visit rules, assisted-search capacity defaults, and the first terms
// version. Insert-if-missing like 04_settings.ts, so a value an Admin changed is never reset by a redeploy.
const settings = [
  { key: 'earn_visit_kes', value: 50, max_value: 100000, description: 'Agent pay for one recorded weekly verification visit, whole KES' },
  { key: 'earn_building_kes', value: 100, max_value: 100000, description: 'Pay to the agent who submitted a building that Admin approves, whole KES' },
  { key: 'earn_assisted_kes', value: 600, max_value: 100000, description: 'Agent pay for a closed assisted search, whole KES' },
  { key: 'earn_tip_kes', value: 100, max_value: 100000, description: 'Caretaker reward for a confirmed vacancy report, whole KES' },
  { key: 'visit_photo_max_age_minutes', value: 60, max_value: 1440, description: 'A visit photo must have been uploaded at most this many minutes before the visit is recorded' },
  { key: 'visit_reminder_after_days', value: 5, max_value: 60, description: 'Days without a recorded visit before an assigned agent is reminded' },
  { key: 'spot_check_percent', value: 10, min_value: 0, max_value: 100, description: 'Share of recorded visits the Admin spot-checks each month' },
  { key: 'tip_cooldown_days', value: 7, max_value: 365, description: 'A space type earns one caretaker vacancy reward per this many days' },
  { key: 'assisted_dispute_days', value: 3, max_value: 60, description: 'Days after a completed assisted search in which the hunter can dispute it' },
  { key: 'assisted_default_max_open', value: 3, max_value: 50, description: 'Open assisted searches per agent when Admin has not set a capacity' },
  { key: 'assisted_default_weekly_minutes', value: 480, min_value: 60, max_value: 6000, description: 'Assisted search minutes per agent per Nairobi week when Admin has not set a capacity' },
];

const TERMS_V1 = {
  version: '2026-12',
  price_kes: 1500,
  refund_kes: 1000,
  max_viewings: 3,
  window_days: 7,
  body_en:
    'For KES 1,500 an Azkeja agent searches for a home for you for 7 days from the day an agent is assigned and arranges up to 3 viewings. ' +
    'The agent may show you units that are not listed on Azkeja; those are marked "Not Azkeja-verified". ' +
    'If the agent finds nothing, KES 1,000 is refunded and KES 500 is kept. If you cancel before the agent starts, the full KES 1,500 is refunded. ' +
    'Azkeja does not set or take any rent or agency fee from the landlord.',
  body_sw:
    'Kwa KES 1,500 wakala wa Azkeja atakutafutia makazi kwa siku 7 kuanzia siku wakala anapopangiwa, na kupanga hadi ziara 3 za kutazama. ' +
    'Wakala anaweza kukuonyesha nyumba ambazo hazijaorodheshwa kwenye Azkeja; hizo zimewekwa alama "Haijathibitishwa na Azkeja". ' +
    'Wakala asipopata kitu, KES 1,000 inarudishwa na KES 500 inabaki. Ukighairi kabla wakala hajaanza, KES 1,500 yote inarudishwa. ' +
    'Azkeja haiweki wala kuchukua kodi au ada ya uwakala kutoka kwa mwenye nyumba.',
};

export async function seed(knex: Knex): Promise<void> {
  await knex('settings').insert(settings).onConflict('key').ignore();
  await knex('assisted_search_terms').insert(TERMS_V1).onConflict('version').ignore();
}
