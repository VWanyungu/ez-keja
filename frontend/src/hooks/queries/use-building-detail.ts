import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import {
  buildCommuteQuery,
  getCommute,
  getPublicBuilding,
  getPublicServices,
  getPublicSpaceType,
  recordContactEvent,
  type CommuteRequestParams,
} from '@/api/buildings';
import { queryKeys } from '@/api/query-keys';

export function usePublicBuilding(buildingId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.buildings.detail(buildingId ?? ''),
    queryFn: () => getPublicBuilding(buildingId!),
    enabled: Boolean(buildingId),
  });
}

export function usePublicSpaceType(spaceTypeId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.buildings.spaceType(spaceTypeId ?? ''),
    queryFn: () => getPublicSpaceType(spaceTypeId!),
    enabled: Boolean(spaceTypeId),
  });
}

export function useBuildingCommute(params: CommuteRequestParams | null) {
  const query = params ? buildCommuteQuery(params) : '';
  return useQuery({
    queryKey: queryKeys.buildings.commute(params?.buildingId ?? '', query),
    queryFn: () => getCommute(params!),
    enabled: Boolean(params && params.destination.trim().length >= 2),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useRecordContactEvent(buildingId: string) {
  return useMutation({
    mutationFn: (spaceTypeId?: string | null) => recordContactEvent(buildingId, spaceTypeId),
  });
}

/** The services directory: one area, or every area when `areaId` is left out. */
export function usePublicServices(areaId?: string) {
  return useQuery({
    queryKey: queryKeys.buildings.services(areaId),
    queryFn: () => getPublicServices(areaId),
    staleTime: 5 * 60_000,
    // Filters refetch on every change; keep the last list up instead of flashing a spinner.
    placeholderData: keepPreviousData,
  });
}

export function useNearbyServices(areaId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.buildings.services(areaId),
    queryFn: () => getPublicServices(areaId),
    enabled: Boolean(areaId),
    staleTime: 5 * 60_000,
  });
}
