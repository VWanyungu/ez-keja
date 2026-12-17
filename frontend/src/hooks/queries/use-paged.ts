import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';

/** A keyset-paged list (`{ items, nextCursor }` or any page with a `nextCursor`): the pages so far, flattened, and "load more". */
export function usePagedQuery<P extends { nextCursor: string | null }, T>(queryKey: QueryKey, fetchPage: (cursor?: string) => Promise<P>, itemsOf: (page: P) => T[]) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
  const pages = query.data?.pages;
  return {
    ...query,
    /** `undefined` until the first page arrives. */
    items: pages?.flatMap(itemsOf),
    first: pages?.[0],
  };
}
