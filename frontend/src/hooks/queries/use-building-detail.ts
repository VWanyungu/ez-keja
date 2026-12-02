import { useMutation, useQuery } from '@tanstack/react-query';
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

export function useNearbyServices(areaId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.buildings.services(areaId),
    queryFn: () => getPublicServices(areaId),
    enabled: Boolean(areaId),
    staleTime: 5 * 60_000,
  });
}
