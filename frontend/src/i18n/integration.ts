// Strings the release 2 pages share on the existing screens: lock states, search extras, assisted-search entry, navigation.
// The Kiswahili text has NOT been reviewed by a native speaker: have one check it before release.
export const enIntegration = {
  // Cards and pages
  'card.vacantNow': 'Vacant now',
  'card.fullyLet': 'Fully let',
  'building.lastVerified': 'Last verified',

  // Search
  'search.vacantOnly': 'Only buildings with a vacancy',
  'search.vacantOnlyLocked': 'Vacancy filter',
  'search.alerts': 'Get an e-mail when a space opens up',
  'search.alertsLocked': 'Vacancy alerts',
  'search.extras': 'More ways to search',

  // Where to ask for help (shown to everyone; the page says when the service is not available)
  'assistedEntry.title': 'Rather have someone search for you?',
  'assistedEntry.body': 'An Azkeja agent looks for places that match what you need and arranges the viewings.',
  'assistedEntry.cta': 'Ask for help',
  'assistedEntry.link': 'Ask an agent to search for you',

  // The call modal
  'building.passToCall': 'A House Hunter Pass is needed to see this number.',

  // Navigation and the account page
  'nav.pass': 'House Hunter Pass',
  'nav.ads': 'Advertising',
  'account.links.title': 'Your pages',
  'account.links.label': 'Pages for your account',
} as const;

export const swIntegration: Record<keyof typeof enIntegration, string> = {
  'card.vacantNow': 'Wazi sasa',
  'card.fullyLet': 'Imejaa yote',
  'building.lastVerified': 'Imethibitishwa mwisho',

  'search.vacantOnly': 'Majengo yenye nafasi wazi tu',
  'search.vacantOnlyLocked': 'Kichujio cha nafasi wazi',
  'search.alerts': 'Pata barua pepe nafasi inapopatikana',
  'search.alertsLocked': 'Arifa za nafasi wazi',
  'search.extras': 'Njia zaidi za kutafuta',

  'assistedEntry.title': 'Unapendelea mtu akutafutie?',
  'assistedEntry.body': 'Wakala wa Azkeja anatafuta maeneo yanayokidhi mahitaji yako na kupanga ziara za kuona.',
  'assistedEntry.cta': 'Omba msaada',
  'assistedEntry.link': 'Mwombe wakala akutafutie',

  'building.passToCall': 'Pasi ya Mtafuta Nyumba inahitajika ili kuona namba hii.',

  'nav.pass': 'Pasi ya Mtafuta Nyumba',
  'nav.ads': 'Matangazo',
  'account.links.title': 'Kurasa zako',
  'account.links.label': 'Kurasa za akaunti yako',
};
