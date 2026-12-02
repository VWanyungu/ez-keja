/** One grid for the table header and every row, so the columns line up. Under md a row stacks into a card. */
export const ROW_GRID =
  'grid grid-cols-[1.125rem_minmax(0,1fr)] gap-x-3 gap-y-3 md:grid-cols-[1.125rem_minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,1.5fr)_minmax(0,1.6fr)] md:gap-x-4';

/** A cell sits under the name on small screens and takes its own column from md. */
export const CELL = 'col-start-2 min-w-0 md:col-start-auto';
