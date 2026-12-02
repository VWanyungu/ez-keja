import { api } from './client';
import type {
  CommuteMode,
  CommuteResponse,
  CommuteWhen,
  PublicBuildingPage,
  PublicServicesResponse,
  PublicSpaceTypePage,
} from '@/types/building';

export const getPublicBuilding = (buildingId: string) =>
  api<PublicBuildingPage>(`/buildings/${encodeURIComponent(buildingId)}/public`);

export const getPublicSpaceType = (spaceTypeId: string) =>
  api<PublicSpaceTypePage>(`/space-types/${encodeURIComponent(spaceTypeId)}/public`);

export const recordContactEvent = (buildingId: string, spaceTypeId?: string | null) =>
  api<void>(`/buildings/${encodeURIComponent(buildingId)}/contact-events`, {
    method: 'POST',
    body: JSON.stringify(spaceTypeId ? { spaceTypeId } : {}),
  });

export interface CommuteRequestParams {
  buildingId: string;
  destination: string;
  mode?: CommuteMode;
  when?: CommuteWhen;
  time?: string;
}

export function buildCommuteQuery(params: CommuteRequestParams): string {
  const search = new URLSearchParams({
    buildingId: params.buildingId,
    destination: params.destination.trim(),
  });
  if (params.mode) search.set('mode', params.mode);
  if (params.when && params.when !== 'now') {
    search.set('when', params.when);
    if (params.time) search.set('time', params.time);
  }
  return search.toString();
}

export const getCommute = (params: CommuteRequestParams) =>
  api<CommuteResponse>(`/commute?${buildCommuteQuery(params)}`);

export const getPublicServices = (areaId?: string) => {
  const query = areaId ? `?areaId=${encodeURIComponent(areaId)}` : '';
  return api<PublicServicesResponse>(`/services${query}`);
};
