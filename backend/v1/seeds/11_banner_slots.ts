import type { Knex } from 'knex';

// Banner slots and their list prices (design 03 section 2.4, BR14). Insert-if-missing by code; a price an Admin
// changed is never reset. Sizes are the image dimensions the admin upload form tells the advertiser to use.
const slots = [
  { code: 'home_top', name: 'Home page, above the search form', width_px: 1200, height_px: 300, list_price_kes: 5000 },
  { code: 'search_inline', name: 'Search results, after the third card', width_px: 728, height_px: 180, list_price_kes: 3500 },
  { code: 'building_detail', name: 'Building page, below the unit list', width_px: 728, height_px: 180, list_price_kes: 2500 },
];

export async function seed(knex: Knex): Promise<void> {
  await knex('banner_slots').insert(slots).onConflict('code').ignore();
}
