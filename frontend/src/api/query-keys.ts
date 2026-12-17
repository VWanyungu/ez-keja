export const queryKeys = {
  session: ['session'] as const,
  invite: (token: string) => ['invite', token] as const,
  dataRequests: ['data-requests'] as const,
  reference: {
    areas: ['reference', 'areas'] as const,
    currencies: ['reference', 'currencies'] as const,
    categories: ['reference', 'categories'] as const,
  },
  search: {
    all: ['search'] as const,
    /** `query` is the serialised search string, so equal searches share a cache entry. */
    buildings: (query: string) => ['search', 'buildings', query] as const,
  },
  lister: {
    buildings: ['lister', 'buildings'] as const,
    building: (id: string) => ['lister', 'building', id] as const,
    blockers: (id: string) => ['lister', 'blockers', id] as const,
    photos: (target: string) => ['lister', 'photos', target] as const,
    verification: ['lister', 'verification'] as const,
  },
  buildings: {
    detail: (id: string) => ['buildings', 'public', id] as const,
    commute: (id: string, query: string) => ['buildings', 'commute', id, query] as const,
    spaceType: (id: string) => ['space-types', 'public', id] as const,
    services: (areaId?: string) => ['services', areaId ?? 'all'] as const,
  },
  // Release 2 namespaces. Each area adds its own keys inside its own block and touches no other block.
  pass: {
    all: ['pass'] as const,
    me: ['pass', 'me'] as const,
    charge: (id: string) => ['pass', 'charge', id] as const,
    charges: ['pass', 'charges'] as const,
  },
  assistedSearch: {
    all: ['assisted-search'] as const,
    terms: ['assisted-search', 'terms'] as const,
    list: ['assisted-search', 'list'] as const,
    detail: (id: string) => ['assisted-search', 'detail', id] as const,
    agent: ['assisted-search', 'agent'] as const,
    admin: ['assisted-search', 'admin'] as const,
  },
  earnings: {
    all: ['earnings'] as const,
    mine: ['earnings', 'mine'] as const,
    admin: ['earnings', 'admin'] as const,
  },
  visits: {
    all: ['visits'] as const,
    due: ['visits', 'due'] as const,
    reports: ['visits', 'vacancy-reports'] as const,
    admin: ['visits', 'admin'] as const,
  },
  viewingQueue: {
    all: ['viewing-queue'] as const,
    sessions: (buildingId: string) => ['viewing-queue', 'sessions', buildingId] as const,
    managedSessions: (buildingId: string) => ['viewing-queue', 'managed-sessions', buildingId] as const,
    queue: (sessionId: string) => ['viewing-queue', 'queue', sessionId] as const,
    position: (viewingId: string) => ['viewing-queue', 'position', viewingId] as const,
    slots: (sessionId: string) => ['viewing-queue', 'slots', sessionId] as const,
    mine: ['viewing-queue', 'mine'] as const,
  },
  alerts: {
    all: ['alerts'] as const,
    list: ['alerts', 'list'] as const,
  },
  reviews: {
    all: ['reviews'] as const,
    building: (buildingId: string) => ['reviews', 'building', buildingId] as const,
    admin: ['reviews', 'admin'] as const,
    adminList: (query: string) => ['reviews', 'admin', query] as const,
    eligibility: (buildingId: string) => ['reviews', 'eligibility', buildingId] as const,
  },
  ads: {
    all: ['ads'] as const,
    banner: (slot: string) => ['ads', 'banner', slot] as const,
    admin: ['ads', 'admin'] as const,
    list: (entity: string, query: string) => ['ads', 'admin', entity, query] as const,
    slots: ['ads', 'admin', 'slots'] as const,
    report: (query: string) => ['ads', 'admin', 'report', query] as const,
  },
  videos: {
    all: ['videos'] as const,
    tours: (buildingId: string) => ['videos', 'tours', buildingId] as const,
    manage: (buildingId: string) => ['videos', 'manage', buildingId] as const,
  },
} as const;
