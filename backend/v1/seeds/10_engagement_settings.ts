import type { Knex } from 'knex';

// Release 2 engagement and advertising settings (design 03 section 2.4). Insert-if-missing, so a value an
// Admin changed is never reset by a redeploy. The viewing queue settings are inserted by migration 150051.
const settings = [
  { key: 'featured_price_building_kes', value: 1500, min_value: 0, max_value: 1_000_000, description: 'Default featured building price per month, KES (BR13; billed offline)' },
  { key: 'featured_price_provider_kes', value: 1000, min_value: 0, max_value: 1_000_000, description: 'Default featured service provider price per month, KES (BR13; billed offline)' },
  { key: 'featured_free_months', value: 3, min_value: 0, max_value: 60, description: 'Free featured months offered when a placement is created (admin form default)' },
  { key: 'featured_max_per_search', value: 3, min_value: 1, max_value: 10, description: 'Featured buildings shown above the first page of search results' },
  { key: 'review_min_for_average', value: 3, min_value: 1, max_value: 100, description: 'Published reviews a building needs before its average rating is shown' },
];

export async function seed(knex: Knex): Promise<void> {
  await knex('settings').insert(settings).onConflict('key').ignore();
}
