// Strings shared by every lister page. Page-specific strings live in lister-<page>.ts next to this file.

export const enLister = {
  'lister.nav.buildings': 'My buildings',
  'lister.nav.verification': 'Verification',
  'lister.nav.account': 'My account',
  'lister.nav.help': 'Help',
  'lister.nav.main': 'Lister',

  'lister.badge.verified': 'Verified',
  'lister.badge.pending': 'Pending verification',
  'lister.badge.outdated': 'May be outdated',
  'lister.badge.agent': 'Agent managed',
  'lister.badge.landlord': 'Landlord managed',
  'lister.badge.fullyLet': 'Fully let',
  'lister.badge.draft': 'Draft',

  'lister.vacantNow': 'Vacant now',
  'lister.stepper.decrease': 'One fewer vacant',
  'lister.stepper.increase': 'One more vacant',
  'lister.stillVacant': 'Still {count} vacant',
  'lister.confirmed': 'Confirmed',
  'lister.confirmedToday': 'Confirmed today',
  'lister.confirmedDay': 'Confirmed 1 day ago',
  'lister.confirmedDays': 'Confirmed {count} days ago',
  'lister.photoAlt': 'Photo of {name}',

  'lister.deposit': 'Deposit {amount}',

  'lister.bulk.skipped': '{count} space types were changed in the meantime and were left as they are.',
  'lister.verification.submitted': 'Submitted for review',
} as const;

export const swLister = {
  'lister.nav.buildings': 'Majengo yangu',
  'lister.nav.verification': 'Uthibitisho',
  'lister.nav.account': 'Akaunti yangu',
  'lister.nav.help': 'Msaada',
  'lister.badge.verified': 'Imethibitishwa',
  'lister.badge.pending': 'Inasubiri uthibitisho',
  'lister.badge.outdated': 'Huenda imepitwa na wakati',
  'lister.badge.agent': 'Inasimamiwa na wakala',
  'lister.badge.landlord': 'Inasimamiwa na mwenye nyumba',
  'lister.badge.fullyLet': 'Imejaa',
  'lister.badge.draft': 'Rasimu',
  'lister.vacantNow': 'Wazi sasa',
  'lister.stillVacant': 'Bado {count} wazi',
  'lister.confirmed': 'Imethibitishwa',
  'lister.confirmedToday': 'Imethibitishwa leo',
  'lister.confirmedDay': 'Imethibitishwa siku 1 iliyopita',
  'lister.confirmedDays': 'Imethibitishwa siku {count} zilizopita',
  'lister.deposit': 'Amana {amount}',
  // UNREVIEWED Kiswahili: these six had no translation (they fell back to English); written by the developer, not yet checked by a native speaker.
  'lister.nav.main': 'Mwenye jengo',
  'lister.stepper.decrease': 'Moja pungufu wazi',
  'lister.stepper.increase': 'Moja zaidi wazi',
  'lister.photoAlt': 'Picha ya {name}',
  'lister.bulk.skipped': 'Aina {count} za nafasi zilibadilishwa wakati huo na zimeachwa kama zilivyo.',
  'lister.verification.submitted': 'Imewasilishwa kwa ukaguzi',
} as const;
