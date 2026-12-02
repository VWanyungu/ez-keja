import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import {
  bulkConfirm,
  confirmVacantCount,
  createBuilding,
  createSpaceType,
  getBuildingDetail,
  getPublishBlockers,
  listAgents,
  listBuildingPhotos,
  listMyBuildings,
  listMyVerificationCases,
  listSpaceTypePhotos,
  markFullyLet,
  publishBuilding,
  removePhoto,
  removeSpaceType,
  setVacantCount,
  submitVerification,
  updateBuilding,
  updateSpaceType,
  uploadBuildingPhoto,
  uploadEvidence,
  uploadSpaceTypePhoto,
  type BuildingInput,
  type SpaceTypeInput,
  type VerificationTarget,
} from '@/api/lister';
import { queryKeys } from '@/api/query-keys';
import { useLanguage } from '@/hooks/use-language';
import type { BuildingPhotoCategory, EvidenceType } from '@/types/lister';

/** The API's own message when it has one (a stale version, a publish blocker), else the generic one. */
function useReportError() {
  const { t } = useLanguage();
  return (err: unknown) => toast.error(err instanceof ApiError ? err.message : t('error.default'));
}

/** The agents a building can be managed by. A few hundred at most, so one list and a client-side pick is enough. */
export const useAgents = () => useQuery({ queryKey: queryKeys.lister.agents, queryFn: listAgents, staleTime: 5 * 60_000 });

// ---- my buildings and availability ------------------------------------------------------------

export const useMyBuildings = () => useQuery({ queryKey: queryKeys.lister.buildings, queryFn: listMyBuildings });

/** Every availability change refreshes the dashboard and the editor's building detail, which both carry the counts. */
function useRefreshBuildings() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['lister'] });
}

export function useSetVacantCount() {
  const refresh = useRefreshBuildings();
  const report = useReportError();
  return useMutation({
    mutationFn: ({ spaceTypeId, vacantCount }: { spaceTypeId: string; vacantCount: number }) =>
      setVacantCount(spaceTypeId, vacantCount),
    onSuccess: refresh,
    onError: report,
  });
}

export function useConfirmVacantCount() {
  const refresh = useRefreshBuildings();
  const report = useReportError();
  return useMutation({
    mutationFn: ({ spaceTypeId, vacantCount }: { spaceTypeId: string; vacantCount?: number }) =>
      confirmVacantCount(spaceTypeId, vacantCount),
    onSuccess: refresh,
    onError: report,
  });
}

export function useMarkFullyLet() {
  const refresh = useRefreshBuildings();
  const report = useReportError();
  return useMutation({ mutationFn: markFullyLet, onSuccess: refresh, onError: report });
}

export function useBulkConfirm() {
  const refresh = useRefreshBuildings();
  const report = useReportError();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: bulkConfirm,
    onSuccess: (result) => {
      // A row someone else changed in the meantime is skipped, not failed: say so, the rest went through.
      if (result.skipped.length > 0) toast.warning(t('lister.bulk.skipped', { count: result.skipped.length }));
      return refresh();
    },
    onError: report,
  });
}

// ---- the building editor -----------------------------------------------------------------------

export const useBuildingDetail = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.lister.building(id ?? ''),
    queryFn: () => getBuildingDetail(id!),
    enabled: Boolean(id),
  });

export const usePublishBlockers = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.lister.blockers(id ?? ''),
    queryFn: () => getPublishBlockers(id!),
    enabled: Boolean(id),
  });

/** One building changed: its editor data, its checklist and the dashboard are all stale. */
function useRefreshBuilding(id: string | undefined) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.lister.building(id ?? '') }),
      queryClient.invalidateQueries({ queryKey: queryKeys.lister.blockers(id ?? '') }),
      queryClient.invalidateQueries({ queryKey: queryKeys.lister.buildings }),
    ]);
}

export function useCreateBuilding() {
  const refresh = useRefreshBuildings();
  const report = useReportError();
  return useMutation({
    mutationFn: (input: BuildingInput) => createBuilding(input),
    onSuccess: refresh,
    onError: report,
  });
}

export function useUpdateBuilding(id: string) {
  const refresh = useRefreshBuilding(id);
  const report = useReportError();
  return useMutation({
    mutationFn: ({ version, patch }: { version: number; patch: Partial<BuildingInput> }) => updateBuilding(id, version, patch),
    onSuccess: refresh,
    onError: report,
  });
}

export function usePublishBuilding(id: string) {
  const refresh = useRefreshBuilding(id);
  const report = useReportError();
  return useMutation({ mutationFn: () => publishBuilding(id), onSuccess: refresh, onError: report });
}

export function useCreateSpaceType(buildingId: string) {
  const refresh = useRefreshBuilding(buildingId);
  const report = useReportError();
  return useMutation({
    mutationFn: (input: SpaceTypeInput & { vacantCount: number }) => createSpaceType(buildingId, input),
    onSuccess: refresh,
    onError: report,
  });
}

export function useUpdateSpaceType(buildingId: string) {
  const refresh = useRefreshBuilding(buildingId);
  const report = useReportError();
  return useMutation({
    mutationFn: ({ id, version, patch }: { id: string; version: number; patch: Partial<SpaceTypeInput> }) =>
      updateSpaceType(id, version, patch),
    onSuccess: refresh,
    onError: report,
  });
}

export function useRemoveSpaceType(buildingId: string) {
  const refresh = useRefreshBuilding(buildingId);
  const report = useReportError();
  return useMutation({ mutationFn: removeSpaceType, onSuccess: refresh, onError: report });
}

// ---- photos ------------------------------------------------------------------------------------

export const useBuildingPhotos = (buildingId: string | undefined) =>
  useQuery({
    queryKey: queryKeys.lister.photos(`building:${buildingId ?? ''}`),
    queryFn: () => listBuildingPhotos(buildingId!),
    enabled: Boolean(buildingId),
  });

export const useSpaceTypePhotos = (spaceTypeId: string | undefined) =>
  useQuery({
    queryKey: queryKeys.lister.photos(`space-type:${spaceTypeId ?? ''}`),
    queryFn: () => listSpaceTypePhotos(spaceTypeId!),
    enabled: Boolean(spaceTypeId),
  });

/** Any photo change can flip a checklist item (cover, photos per space type), so the whole lister cache goes stale. */
function useRefreshPhotos() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['lister'] });
}

export function useUploadBuildingPhoto(buildingId: string) {
  const refresh = useRefreshPhotos();
  const report = useReportError();
  return useMutation({
    mutationFn: ({ category, file }: { category: BuildingPhotoCategory; file: File }) => uploadBuildingPhoto(buildingId, category, file),
    onSuccess: refresh,
    onError: report,
  });
}

export function useUploadSpaceTypePhoto(spaceTypeId: string) {
  const refresh = useRefreshPhotos();
  const report = useReportError();
  return useMutation({
    mutationFn: (file: File) => uploadSpaceTypePhoto(spaceTypeId, file),
    onSuccess: refresh,
    onError: report,
  });
}

export function useRemovePhoto() {
  const refresh = useRefreshPhotos();
  const report = useReportError();
  return useMutation({ mutationFn: removePhoto, onSuccess: refresh, onError: report });
}

// ---- verification ------------------------------------------------------------------------------

export const useMyVerificationCases = () =>
  useQuery({ queryKey: queryKeys.lister.verification, queryFn: listMyVerificationCases, select: (page) => page.items });

/** Uploads the file, then files the case with it: the two calls are one action to the lister. */
export function useSubmitVerification() {
  const queryClient = useQueryClient();
  const report = useReportError();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: async ({ target, evidenceType, file }: { target: VerificationTarget; evidenceType: EvidenceType; file: File }) => {
      const evidence = await uploadEvidence(file);
      return submitVerification(target, evidenceType, evidence.id);
    },
    onSuccess: () => {
      toast.success(t('lister.verification.submitted'));
      return queryClient.invalidateQueries({ queryKey: ['lister'] });
    },
    onError: report,
  });
}
