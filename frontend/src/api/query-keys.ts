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
} as const;
