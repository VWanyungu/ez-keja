import { z } from 'zod';
import type { BuildingInput, SpaceTypeInput } from '@/api/lister';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';

type Translate = (key: MessageKey, params?: MessageParams) => string;

// Limits mirror backend/v1/modules/{buildings,space-types}/schemas.ts.
const MAX_MONEY = 999_999_999_999.99;
const MAX_SIZE_SQM = 999_999.99;
const MAX_VACANT_COUNT = 1_000_000;

export function createBuildingSchema(t: Translate) {
  return z
    .object({
      name: z.string().trim().min(1, t('form.required')).max(150, t('lister.editor.error.nameTooLong')),
      areaId: z.string().min(1, t('lister.editor.error.areaRequired')),
      managementType: z.enum(['agent', 'landlord']),
      // The managing agency's name; only used (and required) while managementType is 'agent'.
      managingAgencyName: z.string().trim().max(150, t('lister.editor.error.nameTooLong')),
      landlordName: z.string().trim().max(150, t('lister.editor.error.nameTooLong')),
      // Null until set: by typing, "use my location", "use the area centre" or the map pin (any one is enough).
      latitude: z.number().min(-90).max(90).nullable(),
      longitude: z.number().min(-180).max(180).nullable(),
      description: z.string().trim().max(5000, t('lister.editor.error.descriptionTooLong')),
    })
    .superRefine((v, ctx) => {
      if (v.managementType === 'agent' && v.managingAgencyName === '') {
        ctx.addIssue({ code: 'custom', path: ['managingAgencyName'], message: t('lister.editor.error.agentRequired') });
      }
      if (v.latitude === null || v.longitude === null) {
        ctx.addIssue({ code: 'custom', path: ['latitude'], message: t('lister.editor.error.pinRequired') });
      }
    });
}

export type BuildingFormValues = z.infer<ReturnType<typeof createBuildingSchema>>;

/** The API body for the form, or null while the location or (for an agent building) the agency is missing. */
export function toBuildingInput(values: BuildingFormValues): BuildingInput | null {
  if (values.latitude === null || values.longitude === null) return null;
  const agent = values.managementType === 'agent';
  if (agent && values.managingAgencyName === '') return null;
  return {
    name: values.name,
    areaId: values.areaId,
    latitude: values.latitude,
    longitude: values.longitude,
    description: values.description || null,
    managementType: values.managementType,
    managingAgencyName: agent ? values.managingAgencyName : null,
    // Only a landlord-managed building has a landlord name; an agent-managed one keeps whatever it has.
    ...(agent ? {} : { landlordName: values.landlordName || null }),
  };
}

export function createSpaceTypeSchema(t: Translate) {
  return z
    .object({
      name: z.string().trim().min(1, t('form.required')).max(100, t('lister.editor.error.spaceNameTooLong')),
      categoryId: z.string().min(1, t('lister.editor.error.categoryRequired')),
      sizeSqm: z.number(t('lister.editor.error.sizeInvalid')).positive(t('lister.editor.error.sizeInvalid')).max(MAX_SIZE_SQM, t('lister.editor.error.sizeInvalid')).nullable(),
      rentMode: z.enum(['fixed', 'on_interest']),
      rentAmount: z.number(t('lister.editor.error.rentRequired')).positive(t('lister.editor.error.rentRequired')).max(MAX_MONEY, t('lister.editor.error.rentRequired')).nullable(),
      currencyId: z.string().min(1, t('lister.editor.error.currencyRequired')),
      depositAmount: z.number(t('lister.editor.error.amountInvalid')).min(0, t('lister.editor.error.amountInvalid')).max(MAX_MONEY, t('lister.editor.error.amountInvalid')),
      vacantCount: z.number(t('lister.editor.error.countInvalid')).int(t('lister.editor.error.countInvalid')).min(0, t('lister.editor.error.countInvalid')).max(MAX_VACANT_COUNT, t('lister.editor.error.countInvalid')),
    })
    .superRefine((v, ctx) => {
      if (v.rentMode === 'fixed' && v.rentAmount === null) {
        ctx.addIssue({ code: 'custom', path: ['rentAmount'], message: t('lister.editor.error.rentRequired') });
      }
    });
}

export type SpaceTypeFormValues = z.infer<ReturnType<typeof createSpaceTypeSchema>>;

/** Everything but the vacant count, which has its own endpoints once the space type exists. Rent on interest has no amount. */
export function toSpaceTypeInput(values: SpaceTypeFormValues): SpaceTypeInput {
  return {
    name: values.name,
    categoryId: values.categoryId,
    rentMode: values.rentMode,
    rentAmount: values.rentMode === 'fixed' ? values.rentAmount : null,
    currencyId: values.currencyId,
    depositAmount: values.depositAmount,
    sizeSqm: values.sizeSqm,
  };
}
