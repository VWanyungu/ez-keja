// Mirrors backend/v1/modules/alerts (service.ts AlertView, schemas.ts). A criterion is an area, or a centre point and a radius.

export const MAX_ALERTS = 5;

export interface VacancyAlert {
  id: string;
  areaId: string | null;
  areaName: string | null;
  lat: number | null;
  lng: number | null;
  radiusKm: number | null;
  rentMin: number | null;
  rentMax: number | null;
  currencyId: string | null;
  categoryId: string | null;
  isActive: boolean;
  createdAt: string;
}

/** The criteria of a new alert: exactly one of `areaId` or `lat`, `lng` and `radiusKm` together; a rent range needs `currencyId`. */
export interface AlertInput {
  areaId?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  rentMin?: number;
  rentMax?: number;
  currencyId?: string;
  categoryId?: string;
}
