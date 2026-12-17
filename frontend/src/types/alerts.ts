// Contract: 03-engagement-advertising.md, sections 2.2, 3.2 and 4. A criterion is an area, or a centre point and a radius.

export const MAX_ALERTS = 5;

export interface VacancyAlert {
  id: string;
  areaId: string | null;
  centerLat: number | null;
  centerLng: number | null;
  radiusKm: number | null;
  rentMin: number | null;
  rentMax: number | null;
  currencyId: string | null;
  categoryId: string | null;
  isActive: boolean;
  createdAt: string;
}

/** The criteria of an alert: exactly one of `areaId` or the centre point with `radiusKm`. */
export interface AlertInput {
  areaId?: string;
  centerLat?: number;
  centerLng?: number;
  radiusKm?: number;
  rentMin?: number;
  rentMax?: number;
  currencyId?: string;
  categoryId?: string;
}
