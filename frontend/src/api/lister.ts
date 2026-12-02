import type {
  Agent,
  Building,
  BuildingDetail,
  BuildingPhotoCategory,
  BulkConfirmItem,
  BulkConfirmResult,
  EvidenceFile,
  EvidenceType,
  ManagementType,
  MyBuilding,
  Photo,
  PublishBlockers,
  PublishResult,
  RentMode,
  SpaceType,
  VerificationCase,
} from '@/types/lister';
import { api } from './client';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export const listAgents = () => api<Agent[]>('/agents');

// ---- buildings ---------------------------------------------------------------------------------

export const listMyBuildings = () => api<MyBuilding[]>('/buildings/mine');

export const getBuildingDetail = (id: string) => api<BuildingDetail>(`/buildings/${id}`);

export interface BuildingInput {
  name: string;
  areaId: string;
  latitude: number;
  longitude: number;
  description: string | null;
  managementType: ManagementType;
  /** Only for a landlord-managed building whose landlord has no account. */
  landlordName?: string | null;
  managingAgentId?: string | null;
  landlordUserId?: string | null;
}

export const createBuilding = (input: BuildingInput) => api<Building>('/buildings', json('POST', input));

/** `version` is the optimistic lock: a stale one is a 409 `STALE_VERSION`. */
export const updateBuilding = (id: string, version: number, patch: Partial<BuildingInput>) =>
  api<Building>(`/buildings/${id}`, json('PATCH', { version, ...patch }));

export const getPublishBlockers = (id: string) => api<PublishBlockers>(`/buildings/${id}/publish-blockers`);

export const publishBuilding = (id: string) => api<PublishResult>(`/buildings/${id}/publish`, json('POST'));

// ---- space types -------------------------------------------------------------------------------

export interface SpaceTypeInput {
  name: string;
  categoryId: string;
  rentMode: RentMode;
  rentAmount: number | null;
  currencyId: string;
  depositAmount: number;
  sizeSqm: number | null;
}

export const createSpaceType = (buildingId: string, input: SpaceTypeInput & { vacantCount: number }) =>
  api<SpaceType>(`/buildings/${buildingId}/space-types`, json('POST', input));

export const updateSpaceType = (id: string, version: number, patch: Partial<SpaceTypeInput>) =>
  api<SpaceType>(`/space-types/${id}`, json('PATCH', { version, ...patch }));

export const removeSpaceType = (id: string) => api<{ id: string }>(`/space-types/${id}`, json('DELETE'));

// ---- availability ------------------------------------------------------------------------------

export const setVacantCount = (spaceTypeId: string, vacantCount: number) =>
  api<SpaceType>(`/space-types/${spaceTypeId}/vacant-count`, json('PUT', { vacantCount }));

/** "Still N vacant": with a count it confirms that count, without one the count is left as it is. */
export const confirmVacantCount = (spaceTypeId: string, vacantCount?: number) =>
  api<SpaceType>(`/space-types/${spaceTypeId}/confirm`, json('POST', vacantCount === undefined ? undefined : { vacantCount }));

export const markFullyLet = (spaceTypeId: string) => api<SpaceType>(`/space-types/${spaceTypeId}/fully-let`, json('POST'));

export const bulkConfirm = (items: BulkConfirmItem[]) =>
  api<BulkConfirmResult>('/availability/bulk-confirm', json('POST', { items }));

// ---- photos ------------------------------------------------------------------------------------

/** The upload is the raw file as the request body, with its type in Content-Type. */
const upload = (file: File): RequestInit => ({
  method: 'POST',
  body: file,
  headers: { 'Content-Type': file.type, 'x-file-name': encodeURIComponent(file.name) },
});

export const listBuildingPhotos = (buildingId: string) => api<Photo[]>(`/buildings/${buildingId}/photos`);

export const listSpaceTypePhotos = (spaceTypeId: string) => api<Photo[]>(`/space-types/${spaceTypeId}/photos`);

export const uploadBuildingPhoto = (buildingId: string, category: BuildingPhotoCategory, file: File) =>
  api<Photo>(`/buildings/${buildingId}/photos?category=${category}`, upload(file));

export const uploadSpaceTypePhoto = (spaceTypeId: string, file: File) =>
  api<Photo>(`/space-types/${spaceTypeId}/photos`, upload(file));

export const removePhoto = (photoId: string) => api<{ id: string }>(`/photos/${photoId}`, json('DELETE'));

// ---- verification ------------------------------------------------------------------------------

export const listMyVerificationCases = () => api<{ items: VerificationCase[] }>('/verification/mine?limit=100');

export const uploadEvidence = (file: File) => api<EvidenceFile>('/files/evidence', upload(file));

export type VerificationTarget = { type: 'account' } | { type: 'building'; buildingId: string };

export const submitVerification = (target: VerificationTarget, evidenceType: EvidenceType, fileId: string) =>
  api<VerificationCase>(
    target.type === 'account' ? '/verification/account' : `/verification/buildings/${target.buildingId}`,
    json('POST', { evidence: [{ evidenceType, fileId }] }),
  );
