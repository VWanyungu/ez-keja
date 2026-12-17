import { describe, expect, it } from 'vitest';
import { translate } from '@/i18n/translate';
import { createBuildingSchema, createSpaceTypeSchema, toBuildingInput, toSpaceTypeInput, type BuildingFormValues, type SpaceTypeFormValues } from './lister';

const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate('en', key, params);

describe('building schema', () => {
  const schema = createBuildingSchema(t);
  const valid: BuildingFormValues = {
    name: ' Mountain View ',
    areaId: 'area-1',
    managementType: 'agent',
    managingAgencyName: 'Acme Agents',
    landlordName: '',
    latitude: -1.36,
    longitude: 36.65,
    description: '',
  };

  it('trims the name and accepts a complete form', () => {
    const result = schema.safeParse(valid);
    expect(result.success && result.data.name).toBe('Mountain View');
  });

  it('asks for an area and a location', () => {
    const result = schema.safeParse({ ...valid, areaId: '', latitude: null, longitude: null });
    const paths = result.success ? [] : result.error.issues.map((issue) => issue.path[0]);
    expect(paths).toEqual(expect.arrayContaining(['areaId', 'latitude']));
  });

  it('needs both coordinates, within range', () => {
    expect(schema.safeParse({ ...valid, longitude: null }).success).toBe(false);
    expect(schema.safeParse({ ...valid, latitude: 91 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, longitude: -181 }).success).toBe(false);
  });

  it('asks for the agency name when an agent manages the building, and not for a landlord', () => {
    const result = schema.safeParse({ ...valid, managingAgencyName: '' });
    expect(result.success ? [] : result.error.issues.map((issue) => issue.path[0])).toEqual(['managingAgencyName']);
    expect(schema.safeParse({ ...valid, managementType: 'landlord', managingAgencyName: '' }).success).toBe(true);
  });

  it('builds the API body: the named agency manages an agent building, a landlord building carries the landlord name', () => {
    expect(toBuildingInput(valid)).toMatchObject({ managementType: 'agent', managingAgencyName: 'Acme Agents', description: null });
    expect(toBuildingInput(valid)).not.toHaveProperty('landlordName');
    expect(toBuildingInput({ ...valid, managementType: 'landlord', landlordName: 'Wanjiru' })).toMatchObject({
      managingAgencyName: null,
      landlordName: 'Wanjiru',
    });
    expect(toBuildingInput({ ...valid, latitude: null })).toBeNull();
    expect(toBuildingInput({ ...valid, managingAgencyName: '' })).toBeNull();
  });
});

describe('space type schema', () => {
  const schema = createSpaceTypeSchema(t);
  const valid: SpaceTypeFormValues = {
    name: 'Bedsitter A',
    categoryId: 'cat-1',
    sizeSqm: 24,
    rentMode: 'fixed',
    rentAmount: 9500,
    currencyId: 'cur-1',
    depositAmount: 9500,
    vacantCount: 2,
  };

  it('accepts a complete space type', () => {
    expect(schema.safeParse(valid).success).toBe(true);
  });

  it('needs a rent above zero when the rent is shown, and none when it is on interest', () => {
    expect(schema.safeParse({ ...valid, rentAmount: null }).success).toBe(false);
    expect(schema.safeParse({ ...valid, rentAmount: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, rentMode: 'on_interest', rentAmount: null }).success).toBe(true);
  });

  it('rejects a negative deposit and a fractional vacant count, and lets the size stay empty', () => {
    expect(schema.safeParse({ ...valid, depositAmount: -1 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, vacantCount: 1.5 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, sizeSqm: null }).success).toBe(true);
  });

  it('drops the rent amount on interest and leaves the vacant count out of the body', () => {
    const body = toSpaceTypeInput({ ...valid, rentMode: 'on_interest' });
    expect(body.rentAmount).toBeNull();
    expect(body).not.toHaveProperty('vacantCount');
  });
});
