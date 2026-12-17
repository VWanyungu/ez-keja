import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';
import type { Area } from '@/types/reference';
import type { AlertInput } from '@/types/alerts';

type Translate = (key: MessageKey, params?: MessageParams) => string;

// The API's limits (backend alerts/schemas.ts); keep the two in step.
export const RADIUS_MIN_KM = 0.5;
export const RADIUS_MAX_KM = 25;

/**
 * What the alert form holds. Empty strings mean "not set"; numbers stay text until submit so a blank field is not a zero.
 * A blank currency means the default (KES), filled in at submit.
 */
export function createAlertSchema(t: Translate) {
  const amount = z.string().refine((v) => v === '' || (Number.isFinite(Number(v)) && Number(v) >= 0), t('alerts.form.amountInvalid'));
  return z
    .object({
      where: z.enum(['area', 'radius']),
      areaId: z.string().min(1, t('alerts.form.areaRequired')),
      radiusKm: z.string(),
      categoryId: z.string(),
      rentMin: amount,
      rentMax: amount,
      currencyId: z.string(),
    })
    .superRefine((v, ctx) => {
      if (v.where === 'radius') {
        const km = Number(v.radiusKm);
        if (v.radiusKm === '' || !Number.isFinite(km) || km < RADIUS_MIN_KM || km > RADIUS_MAX_KM) {
          ctx.addIssue({ code: 'custom', path: ['radiusKm'], message: t('alerts.form.radiusRange', { min: RADIUS_MIN_KM, max: RADIUS_MAX_KM }) });
        }
      }
      if (v.rentMin !== '' && v.rentMax !== '' && Number(v.rentMin) > Number(v.rentMax)) {
        ctx.addIssue({ code: 'custom', path: ['rentMax'], message: t('alerts.form.rentOrder') });
      }
    });
}

export type AlertFormValues = z.infer<ReturnType<typeof createAlertSchema>>;

/**
 * The API body for the form: an area, or the area's centre as the point of a radius. A radius around an area's centre is what the
 * form offers (there is no map picker), so the point always comes from a known area.
 */
export function toAlertInput(values: AlertFormValues, areas: Area[]): AlertInput {
  const input: AlertInput = {};
  if (values.where === 'area') {
    input.areaId = values.areaId;
  } else {
    const centre = areas.find((a) => a.id === values.areaId);
    if (centre) Object.assign(input, { lat: centre.centreLat, lng: centre.centreLng, radiusKm: Number(values.radiusKm) });
  }
  if (values.categoryId) input.categoryId = values.categoryId;
  if (values.rentMin !== '') input.rentMin = Number(values.rentMin);
  if (values.rentMax !== '') input.rentMax = Number(values.rentMax);
  if (values.rentMin !== '' || values.rentMax !== '') input.currencyId = values.currencyId;
  return input;
}
