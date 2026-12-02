// Strings for the My buildings page (SCR-07). There is no plural machinery, so counts that read differently at 1 have a One and a Many key.
export const enListerBuildings = {
  'lister.buildings.title': 'My buildings',
  'lister.buildings.import': 'Import (CSV)',
  'lister.buildings.importSoon': 'CSV import is coming soon',
  'lister.buildings.add': 'Add a building',

  'lister.buildings.summary.buildings': 'Buildings',
  'lister.buildings.summary.buildingsNote': '{verified} verified, {pending} pending',
  'lister.buildings.summary.vacant': 'Vacant spaces',
  'lister.buildings.summary.vacantNoteOne': 'Across 1 space type',
  'lister.buildings.summary.vacantNoteMany': 'Across {count} space types',
  'lister.buildings.summary.confirming': 'Need confirming',
  'lister.buildings.summary.compliance': 'Update compliance',

  'lister.buildings.filter.label': 'Filter buildings',
  'lister.buildings.filter.all': 'All buildings',
  'lister.buildings.filter.confirming': 'Needs confirming',
  'lister.buildings.filter.fullyLet': 'Fully let',
  'lister.buildings.search': 'Search buildings',

  'lister.buildings.bulk.selectedOne': '1 space type selected',
  'lister.buildings.bulk.selectedMany': '{count} space types selected',
  'lister.buildings.bulk.clear': 'Clear',
  'lister.buildings.bulk.confirm': 'Confirm vacant counts as shown',

  'lister.buildings.card.vacantAcrossOne': 'vacant across 1 space type',
  'lister.buildings.card.vacantAcrossMany': 'vacant across {count} space types',
  'lister.buildings.card.edit': 'Edit building',
  'lister.buildings.card.addSpaceType': 'Add space type',
  'lister.buildings.card.collapse': 'Hide the space types of {name}',
  'lister.buildings.card.expand': 'Show the space types of {name}',
  'lister.buildings.card.noSpaceTypes': 'No space types yet. Add one to start listing vacancies.',

  'lister.buildings.table.spaceType': 'Space type',
  'lister.buildings.table.rentDeposit': 'Rent and deposit',
  'lister.buildings.table.lastConfirmed': 'Last confirmed',
  'lister.buildings.table.actions': 'Actions',
  'lister.buildings.table.selectAll': 'Select every vacant space type of {name}',
  'lister.buildings.table.selectRow': 'Select {name}',

  'lister.buildings.row.size': '{size} m²',
  'lister.buildings.row.edit': 'Edit',
  'lister.buildings.row.editLabel': 'Edit {name}',

  'lister.buildings.empty.title': 'No buildings yet',
  'lister.buildings.empty.body': 'Add your first building to start listing vacant space.',
  'lister.buildings.noMatch.title': 'No buildings match',
  'lister.buildings.noMatch.body': 'Try another search or filter.',
} as const;

export const swListerBuildings = {
  'lister.buildings.title': 'Majengo yangu',
  'lister.buildings.import': 'Leta (CSV)',
  'lister.buildings.importSoon': 'Kuleta kupitia CSV kunakuja hivi karibuni',
  'lister.buildings.add': 'Ongeza jengo',

  'lister.buildings.summary.buildings': 'Majengo',
  'lister.buildings.summary.buildingsNote': '{verified} yamethibitishwa, {pending} yanasubiri',
  'lister.buildings.summary.vacant': 'Nafasi wazi',
  'lister.buildings.summary.vacantNoteOne': 'Katika aina 1 ya nafasi',
  'lister.buildings.summary.vacantNoteMany': 'Katika aina {count} za nafasi',
  'lister.buildings.summary.confirming': 'Zinahitaji kuthibitishwa',
  'lister.buildings.summary.compliance': 'Usasishaji kwa wakati',

  'lister.buildings.filter.label': 'Chuja majengo',
  'lister.buildings.filter.all': 'Majengo yote',
  'lister.buildings.filter.confirming': 'Yanahitaji kuthibitishwa',
  'lister.buildings.filter.fullyLet': 'Yamejaa',
  'lister.buildings.search': 'Tafuta majengo',

  'lister.buildings.bulk.selectedOne': 'Aina 1 ya nafasi imechaguliwa',
  'lister.buildings.bulk.selectedMany': 'Aina {count} za nafasi zimechaguliwa',
  'lister.buildings.bulk.clear': 'Futa chaguo',
  'lister.buildings.bulk.confirm': 'Thibitisha idadi zilizo wazi kama zilivyo',

  'lister.buildings.card.vacantAcrossOne': 'wazi katika aina 1 ya nafasi',
  'lister.buildings.card.vacantAcrossMany': 'wazi katika aina {count} za nafasi',
  'lister.buildings.card.edit': 'Hariri jengo',
  'lister.buildings.card.addSpaceType': 'Ongeza aina ya nafasi',
  'lister.buildings.card.collapse': 'Ficha aina za nafasi za {name}',
  'lister.buildings.card.expand': 'Onyesha aina za nafasi za {name}',
  'lister.buildings.card.noSpaceTypes': 'Bado hakuna aina za nafasi. Ongeza moja ili uanze kutangaza nafasi wazi.',

  'lister.buildings.table.spaceType': 'Aina ya nafasi',
  'lister.buildings.table.rentDeposit': 'Kodi na amana',
  'lister.buildings.table.lastConfirmed': 'Ilithibitishwa mwisho',
  'lister.buildings.table.actions': 'Vitendo',
  'lister.buildings.table.selectAll': 'Chagua aina zote za nafasi wazi za {name}',
  'lister.buildings.table.selectRow': 'Chagua {name}',

  'lister.buildings.row.size': '{size} m²',
  'lister.buildings.row.edit': 'Hariri',
  'lister.buildings.row.editLabel': 'Hariri {name}',

  'lister.buildings.empty.title': 'Bado hakuna majengo',
  'lister.buildings.empty.body': 'Ongeza jengo lako la kwanza ili uanze kutangaza nafasi wazi.',
  'lister.buildings.noMatch.title': 'Hakuna jengo linalolingana',
  'lister.buildings.noMatch.body': 'Jaribu utafutaji au kichujio kingine.',
} as const;
