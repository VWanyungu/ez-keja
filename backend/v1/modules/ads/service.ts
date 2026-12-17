import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { writeAudit } from '../../lib/audit.js';
import { readSettings } from '../../lib/engagement-settings.js';
import { badRequest, conflict, HttpError, notFound } from '../../lib/http-error.js';
import { hasActiveMaintainerSql } from '../../lib/public-catalogue.js';
import { photoUrls } from '../../lib/photo-urls.js';
import type { AuthContext } from '../../middlewares/auth.js';
import { nairobiToday } from './metrics.js';
import type { AdAction, AdListQuery, AdStatus, CampaignFields, PlacementFields, ProviderFields } from './schemas.js';

// node-postgres parses a `date` as local midnight, so read the local calendar parts (toISOString would shift a day east of UTC).
const dateText = (v: unknown): string | null =>
  v == null ? null : v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : String(v).slice(0, 10);

type Row = Record<string, any>; // rows are shaped by the selects below, then mapped to views

export const PLACEMENT_DEFAULTS = { featured_price_building_kes: 1500, featured_price_provider_kes: 1000, featured_free_months: 3 };

const notEditable = (what: string, status: string) => conflict(`This ${what} is ${status}, so that change is not allowed.`, { code: 'AD_NOT_EDITABLE' });
const incomplete = (missing: string[]) => badRequest(`Cannot activate yet. Missing: ${missing.join(', ')}.`, { code: 'AD_INCOMPLETE', data: { missing } });
const badState = (what: string, status: string, action: AdAction) => conflict(`A ${status} ${what} cannot be ${action === 'end' ? 'ended' : action + 'd'}.`, { code: 'AD_STATE' });

const NEXT: Record<AdAction, { from: AdStatus[]; to: AdStatus }> = {
  activate: { from: ['draft'], to: 'active' },
  pause: { from: ['active'], to: 'paused' },
  resume: { from: ['paused'], to: 'active' },
  end: { from: ['draft', 'active', 'paused'], to: 'ended' },
};

const staffAudit = (trx: Knex.Transaction, auth: AuthContext, action: string, objectType: string, objectId: string, changes: Record<string, unknown>) =>
  writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action, objectType, objectId, changes });

/** Which of `incoming` really differ, by name only: the audit row never carries the values of business notes. */
const changedNames = (incoming: object): string[] => Object.entries(incoming).filter(([, v]) => v !== undefined).map(([k]) => k);

/* ---------------------------------------------------------------- campaigns */

const campaignView = (r: Row) => ({
  id: r.id as string,
  slotId: r.slot_id as string,
  slotCode: r.slot_code as string,
  advertiserName: r.advertiser_name as string,
  imageFileId: (r.image_file_id ?? null) as string | null,
  imageUrl: r.public_id ? photoUrls(r.public_id).full : null,
  destinationUrl: (r.destination_url ?? null) as string | null,
  language: r.language as string,
  startsOn: (r.starts_on ?? null) as string | null,
  endsOn: (r.ends_on ?? null) as string | null,
  status: r.status as AdStatus,
  monthlyPriceKes: r.monthly_price_kes as number,
  billingReference: (r.billing_reference ?? null) as string | null,
  notes: (r.notes ?? null) as string | null,
  statusReason: (r.status_reason ?? null) as string | null,
  createdAt: r.created_at as Date,
});

const campaignQuery = (conn: Knex | Knex.Transaction) =>
  conn('ad_campaigns as c')
    .join('banner_slots as s', 's.id', 'c.slot_id')
    .leftJoin('files as f', 'f.id', 'c.image_file_id')
    .select(
      'c.id', 'c.slot_id', 's.code as slot_code', 'c.advertiser_name', 'c.image_file_id', 'f.public_id', 'c.destination_url', 'c.language',
      conn.raw('c.starts_on::text AS starts_on'), conn.raw('c.ends_on::text AS ends_on'), 'c.status', 'c.monthly_price_kes', 'c.billing_reference',
      'c.notes', 'c.status_reason', 'c.created_at',
    );

async function assertSlotAndImage(conn: Knex | Knex.Transaction, f: CampaignFields): Promise<void> {
  if (f.slotId && !(await conn('banner_slots').where({ id: f.slotId }).first('id'))) throw badRequest('Unknown banner slot.', { code: 'UNKNOWN_SLOT' });
  if (f.imageFileId) {
    const file = (await conn('files').where({ id: f.imageFileId }).first('mime_type', 'visibility')) as { mime_type: string; visibility: string } | undefined;
    if (!file || !file.mime_type.startsWith('image/') || file.visibility !== 'public') throw badRequest('"imageFileId" must be an image uploaded through POST /admin/ads/images.', { code: 'UNKNOWN_IMAGE' });
  }
}

export async function createCampaign(auth: AuthContext, f: CampaignFields) {
  return withTx(async (trx) => {
    await assertSlotAndImage(trx, f);
    const { id } = ((await trx('ad_campaigns')
      .insert({
        slot_id: f.slotId, advertiser_name: f.advertiserName, image_file_id: f.imageFileId ?? null, destination_url: f.destinationUrl ?? null,
        language: f.language ?? 'any', starts_on: f.startsOn ?? null, ends_on: f.endsOn ?? null, monthly_price_kes: f.monthlyPriceKes ?? 0,
        billing_reference: f.billingReference ?? null, notes: f.notes ?? null, created_by: auth.user.id,
      })
      .returning('id')) as Array<{ id: string }>)[0]!;
    await staffAudit(trx, auth, 'ad.campaign.create', 'ad_campaign', id, { fields: changedNames(f) });
    return campaignView(await campaignQuery(trx).where('c.id', id).first());
  });
}

export async function listCampaigns(q: AdListQuery) {
  const qb = campaignQuery(db).orderBy('c.created_at', 'desc').orderBy('c.id', 'desc').limit(q.limit);
  if (q.status) qb.where('c.status', q.status);
  if (q.from) qb.whereRaw('c.ends_on >= ?::date', [q.from]);
  if (q.to) qb.whereRaw('c.starts_on <= ?::date', [q.to]);
  return { items: ((await qb) as Row[]).map(campaignView) };
}

const ACTIVE_CAMPAIGN_FIELDS = ['endsOn', 'notes', 'billingReference', 'monthlyPriceKes'];

export async function patchCampaign(auth: AuthContext, id: string, f: CampaignFields) {
  return withTx(async (trx) => {
    const cur = (await trx('ad_campaigns').where({ id }).forUpdate().first()) as Row | undefined;
    if (!cur) throw notFound('Campaign not found.', { code: 'AD_NOT_FOUND' });
    const names = changedNames(f);
    if (cur.status === 'ended' || (cur.status === 'active' && names.some((n) => !ACTIVE_CAMPAIGN_FIELDS.includes(n)))) throw notEditable('campaign', cur.status);
    await assertSlotAndImage(trx, f);
    const next = {
      slot_id: f.slotId ?? cur.slot_id, advertiser_name: f.advertiserName ?? cur.advertiser_name,
      image_file_id: f.imageFileId === undefined ? cur.image_file_id : f.imageFileId, destination_url: f.destinationUrl === undefined ? cur.destination_url : f.destinationUrl,
      language: f.language ?? cur.language, starts_on: f.startsOn === undefined ? dateText(cur.starts_on) : f.startsOn, ends_on: f.endsOn === undefined ? dateText(cur.ends_on) : f.endsOn,
      monthly_price_kes: f.monthlyPriceKes ?? cur.monthly_price_kes, billing_reference: f.billingReference === undefined ? cur.billing_reference : f.billingReference,
      notes: f.notes === undefined ? cur.notes : f.notes,
    };
    if (next.starts_on && next.ends_on && next.ends_on < next.starts_on) throw badRequest('"endsOn" must not be before "startsOn".');
    if (cur.status !== 'draft') {
      const missing = ['image_file_id', 'destination_url', 'starts_on', 'ends_on'].filter((k) => (next as Row)[k] == null);
      if (missing.length) throw incomplete(missing);
    }
    await trx('ad_campaigns').where({ id }).update(next);
    await staffAudit(trx, auth, 'ad.campaign.update', 'ad_campaign', id, { fields: names, ...(f.endsOn !== undefined ? { endsOn: f.endsOn, previousEndsOn: dateText(cur.ends_on) } : {}) });
    return campaignView(await campaignQuery(trx).where('c.id', id).first());
  });
}

/* ---------------------------------------------------------------- placements */

const placementView = (r: Row) => ({
  id: r.id as string,
  buildingId: (r.building_id ?? null) as string | null,
  buildingName: (r.building_name ?? null) as string | null,
  providerId: (r.provider_id ?? null) as string | null,
  providerName: (r.provider_name ?? null) as string | null,
  areaId: r.area_id as string,
  areaName: r.area_name as string,
  startsOn: (r.starts_on ?? null) as string | null,
  endsOn: (r.ends_on ?? null) as string | null,
  status: r.status as AdStatus,
  priceKesPerMonth: r.price_kes_per_month as number,
  freeUntil: (r.free_until ?? null) as string | null,
  billingReference: (r.billing_reference ?? null) as string | null,
  notes: (r.notes ?? null) as string | null,
  statusReason: (r.status_reason ?? null) as string | null,
  createdAt: r.created_at as Date,
});

const placementQuery = (conn: Knex | Knex.Transaction) =>
  conn('featured_placements as p')
    .join('areas as a', 'a.id', 'p.area_id')
    .leftJoin('buildings as b', 'b.id', 'p.building_id')
    .leftJoin('service_providers as sp', 'sp.id', 'p.provider_id')
    .select(
      'p.id', 'p.building_id', 'b.name as building_name', 'p.provider_id', 'sp.name as provider_name', 'p.area_id', 'a.name as area_name',
      conn.raw('p.starts_on::text AS starts_on'), conn.raw('p.ends_on::text AS ends_on'), conn.raw('p.free_until::text AS free_until'),
      'p.status', 'p.price_kes_per_month', 'p.billing_reference', 'p.notes', 'p.status_reason', 'p.created_at',
    );

/** The area of a featured building is the building's own (422); a featured provider's area must be one it serves (422). */
async function assertPlacementArea(trx: Knex.Transaction, subject: { buildingId?: string | null; providerId?: string | null }, areaId: string): Promise<void> {
  if (!(await trx('areas').where({ id: areaId }).first('id'))) throw badRequest('Unknown area.', { code: 'UNKNOWN_REFERENCE' });
  const ok = subject.buildingId
    ? await trx('buildings').where({ id: subject.buildingId, area_id: areaId }).first('id')
    : await trx('provider_areas').where({ provider_id: subject.providerId!, area_id: areaId }).first('id');
  if (!ok) throw new HttpError(422, subject.buildingId ? 'The area of a featured building must be the building\'s own area.' : 'The provider does not serve this area.', { code: 'PLACEMENT_AREA_MISMATCH' });
}

export async function createPlacement(auth: AuthContext, f: PlacementFields) {
  return withTx(async (trx) => {
    if (f.buildingId && !(await trx('buildings').where({ id: f.buildingId }).first('id'))) throw notFound('Building not found.', { code: 'BUILDING_NOT_FOUND' });
    if (f.providerId && !(await trx('service_providers').where({ id: f.providerId }).first('id'))) throw notFound('Provider not found.', { code: 'PROVIDER_NOT_FOUND' });
    await assertPlacementArea(trx, f, f.areaId!);
    const s = await readSettings(trx, PLACEMENT_DEFAULTS);
    const { id } = ((await trx('featured_placements')
      .insert({
        building_id: f.buildingId ?? null, provider_id: f.providerId ?? null, area_id: f.areaId, starts_on: f.startsOn ?? null, ends_on: f.endsOn ?? null,
        price_kes_per_month: f.priceKesPerMonth ?? (f.buildingId ? s.featured_price_building_kes : s.featured_price_provider_kes),
        free_until: f.freeUntil ?? null, billing_reference: f.billingReference ?? null, notes: f.notes ?? null, created_by: auth.user.id,
      })
      .returning('id')) as Array<{ id: string }>)[0]!;
    await staffAudit(trx, auth, 'ad.placement.create', 'featured_placement', id, { fields: changedNames(f), buildingId: f.buildingId ?? null, providerId: f.providerId ?? null });
    return placementView(await placementQuery(trx).where('p.id', id).first());
  });
}

export async function listPlacements(q: AdListQuery) {
  const qb = placementQuery(db).orderBy('p.created_at', 'desc').orderBy('p.id', 'desc').limit(q.limit);
  if (q.status) qb.where('p.status', q.status);
  if (q.areaId) qb.where('p.area_id', q.areaId);
  if (q.from) qb.whereRaw('p.ends_on >= ?::date', [q.from]);
  if (q.to) qb.whereRaw('p.starts_on <= ?::date', [q.to]);
  return { items: ((await qb) as Row[]).map(placementView), defaults: await placementDefaults() };
}

export async function placementDefaults() {
  const s = await readSettings(db, PLACEMENT_DEFAULTS);
  return { priceBuildingKes: s.featured_price_building_kes, priceProviderKes: s.featured_price_provider_kes, freeMonths: s.featured_free_months };
}

const ACTIVE_PLACEMENT_FIELDS = ['endsOn', 'notes', 'billingReference', 'priceKesPerMonth', 'freeUntil'];

/** Same subject and area, dates overlapping, still live (active or paused): refused under a lock so two requests cannot both pass. */
async function assertNoOverlap(trx: Knex.Transaction, p: Row): Promise<void> {
  const subject = p.building_id ?? p.provider_id;
  await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`placement:${subject}:${p.area_id}`]);
  const clash = await trx('featured_placements')
    .whereNot('id', p.id)
    .where('area_id', p.area_id)
    .where(p.building_id ? { building_id: p.building_id } : { provider_id: p.provider_id })
    .whereIn('status', ['active', 'paused'])
    .whereRaw('starts_on <= ?::date AND ends_on >= ?::date', [p.ends_on, p.starts_on])
    .first('id');
  if (clash) throw conflict('This building or provider already has a featured placement in this area for these dates.', { code: 'PLACEMENT_OVERLAP', data: { placementId: clash.id } });
}

async function assertPlacementCanRun(trx: Knex.Transaction, p: Row): Promise<void> {
  const missing = ['starts_on', 'ends_on'].filter((k) => p[k] == null);
  if (missing.length) throw incomplete(missing);
  if (dateText(p.ends_on)! < (await nairobiToday(trx))) throw badRequest('The end date is already past.', { code: 'AD_INCOMPLETE' });
  if (p.building_id) {
    const ok = await trx('buildings as b').where('b.id', p.building_id).where('b.status', 'published').whereRaw(hasActiveMaintainerSql('b')).first('b.id');
    if (!ok) throw conflict('The building is not published with an active maintainer, so it cannot be featured.', { code: 'BUILDING_NOT_PUBLISHED' });
  } else {
    const ok = await trx('service_providers').where({ id: p.provider_id, status: 'active' }).first('id');
    if (!ok) throw conflict('The provider is not active, so it cannot be featured.', { code: 'PROVIDER_NOT_ACTIVE' });
  }
  await assertPlacementArea(trx, { buildingId: p.building_id, providerId: p.provider_id }, p.area_id);
  await assertNoOverlap(trx, p);
}

export async function patchPlacement(auth: AuthContext, id: string, f: PlacementFields) {
  return withTx(async (trx) => {
    const cur = (await trx('featured_placements').where({ id }).forUpdate().first()) as Row | undefined;
    if (!cur) throw notFound('Placement not found.', { code: 'AD_NOT_FOUND' });
    const names = changedNames(f);
    if (cur.status === 'ended' || (cur.status === 'active' && names.some((n) => !ACTIVE_PLACEMENT_FIELDS.includes(n)))) throw notEditable('placement', cur.status);
        const next = {
      area_id: f.areaId ?? cur.area_id, starts_on: f.startsOn === undefined ? dateText(cur.starts_on) : f.startsOn, ends_on: f.endsOn === undefined ? dateText(cur.ends_on) : f.endsOn,
      price_kes_per_month: f.priceKesPerMonth ?? cur.price_kes_per_month, free_until: f.freeUntil === undefined ? dateText(cur.free_until) : f.freeUntil,
      billing_reference: f.billingReference === undefined ? cur.billing_reference : f.billingReference, notes: f.notes === undefined ? cur.notes : f.notes,
    };
    if (next.starts_on && next.ends_on && next.ends_on < next.starts_on) throw badRequest('"endsOn" must not be before "startsOn".');
    if (f.areaId) await assertPlacementArea(trx, { buildingId: cur.building_id, providerId: cur.provider_id }, f.areaId);
    if (cur.status !== 'draft') {
      const merged = { ...cur, ...next };
      const missing = ['starts_on', 'ends_on'].filter((k) => (merged as Row)[k] == null);
      if (missing.length) throw incomplete(missing);
      if (cur.status === 'active' || cur.status === 'paused') await assertNoOverlap(trx, merged);
    }
    await trx('featured_placements').where({ id }).update(next);
    await staffAudit(trx, auth, 'ad.placement.update', 'featured_placement', id, { fields: names, ...(f.endsOn !== undefined ? { endsOn: f.endsOn, previousEndsOn: dateText(cur.ends_on) } : {}) });
    return placementView(await placementQuery(trx).where('p.id', id).first());
  });
}

/* ---------------------------------------------------------------- providers */

const providerView = (r: Row, areaIds: string[]) => ({
  id: r.id as string,
  name: r.name as string,
  categoryId: r.category_id as string,
  description: (r.description ?? null) as string | null,
  phone: r.phone as string,
  languages: r.languages as string[],
  startsOn: (r.starts_on ?? null) as string | null,
  endsOn: (r.ends_on ?? null) as string | null,
  status: r.status as AdStatus,
  areaIds,
  createdAt: r.created_at as Date,
});

const providerQuery = (conn: Knex | Knex.Transaction) =>
  conn('service_providers as sp').select('sp.id', 'sp.name', 'sp.category_id', 'sp.description', 'sp.phone', 'sp.languages', conn.raw('sp.starts_on::text AS starts_on'), conn.raw('sp.ends_on::text AS ends_on'), 'sp.status', 'sp.created_at');

async function withAreas(conn: Knex | Knex.Transaction, rows: Row[]) {
  const links = rows.length ? ((await conn('provider_areas').whereIn('provider_id', rows.map((r) => r.id)).orderBy('area_id').select('provider_id', 'area_id')) as Array<{ provider_id: string; area_id: string }>) : [];
  return rows.map((r) => providerView(r, links.filter((l) => l.provider_id === r.id).map((l) => l.area_id)));
}

async function addAreas(trx: Knex.Transaction, providerId: string, areaIds: string[]): Promise<void> {
  if (areaIds.length === 0) return;
  const found = (await trx('areas').whereIn('id', areaIds).select('id')) as Array<{ id: string }>;
  if (found.length !== areaIds.length) throw badRequest('Unknown area in "areaIds".', { code: 'UNKNOWN_REFERENCE' });
  await trx('provider_areas').insert(areaIds.map((area_id) => ({ provider_id: providerId, area_id }))).onConflict(['provider_id', 'area_id']).ignore();
}

export async function createProvider(auth: AuthContext, f: ProviderFields) {
  return withTx(async (trx) => {
    if (!(await trx('service_categories').where({ id: f.categoryId }).first('id'))) throw badRequest('Unknown service category.', { code: 'UNKNOWN_REFERENCE' });
    const { id } = ((await trx('service_providers')
      .insert({ name: f.name, category_id: f.categoryId, description: f.description ?? null, phone: f.phone, languages: f.languages ?? ['en'], starts_on: f.startsOn ?? null, ends_on: f.endsOn ?? null, created_by: auth.user.id })
      .returning('id')) as Array<{ id: string }>)[0]!;
    await addAreas(trx, id, f.areaIds ?? []);
    await staffAudit(trx, auth, 'ad.provider.create', 'service_provider', id, { fields: changedNames(f) });
    return (await withAreas(trx, [await providerQuery(trx).where('sp.id', id).first()]))[0]!;
  });
}

export async function listProviders(q: AdListQuery) {
  const qb = providerQuery(db).orderBy('sp.created_at', 'desc').orderBy('sp.id', 'desc').limit(q.limit);
  if (q.status) qb.where('sp.status', q.status);
  if (q.areaId) qb.whereExists(db('provider_areas as pa').whereRaw('pa.provider_id = sp.id').where('pa.area_id', q.areaId));
  if (q.from) qb.whereRaw('sp.ends_on >= ?::date', [q.from]);
  if (q.to) qb.whereRaw('sp.starts_on <= ?::date', [q.to]);
  return { items: await withAreas(db, (await qb) as Row[]) };
}

const ACTIVE_PROVIDER_FIELDS = ['description', 'phone', 'languages', 'endsOn', 'areaIds'];

export async function patchProvider(auth: AuthContext, id: string, f: ProviderFields) {
  return withTx(async (trx) => {
    const cur = (await trx('service_providers').where({ id }).forUpdate().first()) as Row | undefined;
    if (!cur) throw notFound('Provider not found.', { code: 'AD_NOT_FOUND' });
    const names = changedNames(f);
    if (cur.status === 'ended' || (cur.status === 'active' && names.some((n) => !ACTIVE_PROVIDER_FIELDS.includes(n)))) throw notEditable('provider', cur.status);
    if (f.categoryId && !(await trx('service_categories').where({ id: f.categoryId }).first('id'))) throw badRequest('Unknown service category.', { code: 'UNKNOWN_REFERENCE' });
        const next = {
      name: f.name ?? cur.name, category_id: f.categoryId ?? cur.category_id, description: f.description === undefined ? cur.description : f.description,
      phone: f.phone ?? cur.phone, languages: f.languages ?? cur.languages, starts_on: f.startsOn === undefined ? dateText(cur.starts_on) : f.startsOn, ends_on: f.endsOn === undefined ? dateText(cur.ends_on) : f.endsOn,
    };
    if (next.starts_on && next.ends_on && next.ends_on < next.starts_on) throw badRequest('"endsOn" must not be before "startsOn".');
    if (cur.status !== 'draft') {
      const missing = ['starts_on', 'ends_on'].filter((k) => (next as Row)[k] == null);
      if (missing.length) throw incomplete(missing);
    }
    await trx('service_providers').where({ id }).update(next);
    await addAreas(trx, id, f.areaIds ?? []);
    await staffAudit(trx, auth, 'ad.provider.update', 'service_provider', id, { fields: names });
    return (await withAreas(trx, [await providerQuery(trx).where('sp.id', id).first()]))[0]!;
  });
}

/* ---------------------------------------------------------------- state changes (all three kinds) */

const KIND = {
  campaigns: { table: 'ad_campaigns', object: 'ad_campaign', what: 'campaign', audit: 'ad.campaign' },
  placements: { table: 'featured_placements', object: 'featured_placement', what: 'placement', audit: 'ad.placement' },
  providers: { table: 'service_providers', object: 'service_provider', what: 'provider', audit: 'ad.provider' },
} as const;

/** activate, pause, resume, end. Pause and end need a reason (FR-ADV-007). The row is locked while it is checked and changed. */
export async function changeAdStatus(auth: AuthContext, kind: keyof typeof KIND, id: string, action: AdAction, reason: string | null) {
  const k = KIND[kind];
  return withTx(async (trx) => {
    const cur = (await trx(k.table).where({ id }).forUpdate().first()) as Row | undefined;
    if (!cur) throw notFound(`${k.what[0]!.toUpperCase()}${k.what.slice(1)} not found.`, { code: 'AD_NOT_FOUND' });
    const rule = NEXT[action];
    if (!rule.from.includes(cur.status)) throw badState(k.what, cur.status, action);
    if (action === 'activate' || action === 'resume') {
      if (kind === 'campaigns') {
        const missing = ['image_file_id', 'destination_url', 'starts_on', 'ends_on'].filter((c) => cur[c] == null);
        if (missing.length) throw incomplete(missing);
      } else if (kind === 'providers') {
        const missing = ['starts_on', 'ends_on'].filter((c) => cur[c] == null);
        if (!(await trx('provider_areas').where({ provider_id: id }).first('id'))) missing.push('areas');
        if (missing.length) throw incomplete(missing);
      } else {
        await assertPlacementCanRun(trx, { ...cur, starts_on: dateText(cur.starts_on), ends_on: dateText(cur.ends_on) });
      }
    }
    await trx(k.table).where({ id }).update({ status: rule.to, ...(kind === 'providers' ? {} : { status_reason: reason }) });
    await staffAudit(trx, auth, `${k.audit}.${action}`, k.object, id, { from: cur.status, to: rule.to, ...(reason ? { reason } : {}) });
    return { id, status: rule.to };
  });
}

/* ---------------------------------------------------------------- slots */

export async function listSlots() {
  const rows = (await db('banner_slots').orderBy('code').select('id', 'code', 'name', 'width_px', 'height_px', 'list_price_kes', 'is_active')) as Row[];
  return rows.map((r) => ({ id: r.id as string, code: r.code as string, name: r.name as string, widthPx: r.width_px as number, heightPx: r.height_px as number, listPriceKes: r.list_price_kes as number, isActive: r.is_active as boolean }));
}

export async function patchSlot(auth: AuthContext, id: string, f: { listPriceKes?: number; isActive?: boolean }) {
  await withTx(async (trx) => {
    const n = await trx('banner_slots').where({ id }).update({ ...(f.listPriceKes !== undefined ? { list_price_kes: f.listPriceKes } : {}), ...(f.isActive !== undefined ? { is_active: f.isActive } : {}) });
    if (n === 0) throw notFound('Banner slot not found.', { code: 'SLOT_NOT_FOUND' });
    await staffAudit(trx, auth, 'ad.slot.update', 'banner_slot', id, { ...f });
  });
  return (await listSlots()).find((s) => s.id === id)!;
}
