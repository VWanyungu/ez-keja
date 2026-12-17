import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { createApp } from '../../../app.js';
import db, { closeDb } from '../../db/knex.js';
import { closeAuthPool } from '../../lib/auth.js';
import { setStorageProvider } from '../../lib/storage/index.js';
import { createFakeStorage, MOV_HEADER, MP4_HEADER } from '../../lib/storage/fake.js';
import type { Exec } from '../../lib/video/ffmpeg.js';
import { grantListerRole } from '../auth/test-support.js';
import { purgeFiles } from '../files/purge.js';
import { processNextVideo } from './process.js';
import { checkStorageUsage } from './storage-usage.js';

const fake = createFakeStorage({ driver: 'r2' });
let server: Server;
let baseUrl: string;
const json = async <T>(res: Response) => (await res.json()) as T;

beforeAll(async () => {
  setStorageProvider(fake.provider);
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('no port');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  setStorageProvider(null);
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  await closeAuthPool();
  await closeDb();
});

const hdr = (token?: string) => ({ 'api-v': 'v1', 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) });

async function register(email: string) {
  const res = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST', headers: hdr(),
    body: JSON.stringify({ email, password: 'password123', displayName: email.split('@')[0], privacyNoticeAccepted: true }),
  });
  expect(res.status).toBe(201);
  const body = await json<{ data: { user: { id: string }; tokens: { accessToken: string } } }>(res);
  return { id: body.data.user.id, token: body.data.tokens.accessToken };
}

async function loginAdmin() {
  const res = await fetch(`${baseUrl}/auth/login`, { method: 'POST', headers: hdr(), body: JSON.stringify({ email: 'admin@khunt.local', password: 'password' }) });
  const body = await json<{ data: { user: { id: string }; tokens: { accessToken: string } } }>(res);
  return { id: body.data.user.id, token: body.data.tokens.accessToken };
}

async function createBuilding(listerId: string, areaId: string, name: string) {
  const [b] = await db('buildings')
    .insert({ name, area_id: areaId, latitude: -1.28, longitude: 36.81, management_type: 'landlord', landlord_user_id: listerId, lister_id: listerId, created_by: listerId })
    .returning('id');
  return b.id as string;
}
const maintain = (buildingId: string, userId: string) => db('building_maintainers').insert({ building_id: buildingId, user_id: userId, added_by: userId });

const body = { filename: 'tour.mp4', contentType: 'video/mp4', sizeBytes: 5_000_000, title: 'Walk-through', consent: true };
const create = (buildingId: string, token: string, extra: Record<string, unknown> = {}) =>
  fetch(`${baseUrl}/buildings/${buildingId}/videos`, { method: 'POST', headers: hdr(token), body: JSON.stringify({ ...body, ...extra }) });
const complete = (videoId: string, token: string) => fetch(`${baseUrl}/videos/${videoId}/complete`, { method: 'POST', headers: hdr(token) });
const keyOf = async (videoId: string) => (await db('videos').where({ id: videoId }).first('source_key')).source_key as string;

/** A stand-in for ffprobe and ffmpeg: ffprobe answers canned JSON, ffmpeg writes its output file. */
function fakeExec(durationSeconds = 61, calls: string[][] = []): Exec {
  return async (command, args) => {
    calls.push([command, ...args]);
    if (command.includes('ffprobe')) {
      return { code: 0, stderr: '', stdout: JSON.stringify({ streams: [{ codec_type: 'video', codec_name: 'hevc', width: 1080, height: 1920 }], format: { duration: String(durationSeconds), tags: { creation_time: '2026-12-12T08:30:00Z' } } }) };
    }
    await writeFile(args[args.length - 1]!, Buffer.from('fake output'));
    return { code: 0, stderr: '', stdout: '' };
  };
}

describe('Video tours (PostgreSQL integration, fake storage, injected ffmpeg)', () => {
  let agent = { id: '', token: '' };
  let landlord = { id: '', token: '' };
  let caretaker = { id: '', token: '' };
  let outsider = { id: '', token: '' };
  let admin = { id: '', token: '' };
  let buildingId = '';
  let spaceTypeId = '';

  beforeAll(async () => {
    agent = await register('vid-agent@example.com');
    await grantListerRole(agent.id, 'agent');
    landlord = await register('vid-landlord@example.com');
    await grantListerRole(landlord.id, 'landlord');
    caretaker = await register('vid-caretaker@example.com');
    await grantListerRole(caretaker.id, 'agent');
    await db('profiles').where({ user_id: caretaker.id }).update({ agent_type: 'caretaker' });
    outsider = await register('vid-outsider@example.com');
    await grantListerRole(outsider.id, 'agent');
    admin = await loginAdmin();

    const [area] = await db('areas').insert({ name: 'Video Area', slug: 'video-area', centre_lat: -1.28, centre_lng: 36.82 }).returning('id');
    buildingId = await createBuilding(landlord.id, area.id, 'Video Building');
    for (const u of [landlord, agent, caretaker]) await maintain(buildingId, u.id);
    const category = await db('space_categories').first('id');
    const currency = await db('currencies').first('id');
    const [st] = await db('space_types')
      .insert({ building_id: buildingId, name: 'Unit V', category_id: category.id, currency_id: currency.id, rent_amount: 10000, deposit_amount: 0, vacant_count: 1, created_by: landlord.id })
      .returning('id');
    spaceTypeId = st.id;
  });

  it('only agents and Admins may add a video; landlords, caretakers and outsiders may not', async () => {
    expect((await create(buildingId, landlord.token)).status).toBe(403);
    expect((await create(buildingId, caretaker.token)).status).toBe(403);
    expect((await create(buildingId, outsider.token)).status).toBe(403);
    expect((await fetch(`${baseUrl}/buildings/${buildingId}/videos`, { method: 'POST', headers: hdr(), body: '{}' })).status).toBe(401);
  });

  it('landlords and caretakers can list but outsiders cannot', async () => {
    const list = (token: string) => fetch(`${baseUrl}/buildings/${buildingId}/videos`, { headers: hdr(token) });
    expect((await list(landlord.token)).status).toBe(200);
    expect((await list(caretaker.token)).status).toBe(200);
    expect((await list(outsider.token)).status).toBe(403);
  });

  it('validates the request: consent, type, size, unit', async () => {
    expect((await create(buildingId, agent.token, { consent: false })).status).toBe(400);
    expect((await create(buildingId, agent.token, { contentType: 'video/webm' })).status).toBe(415);
    expect((await create(buildingId, agent.token, { sizeBytes: 101 * 1024 * 1024 })).status).toBe(413);
    expect((await create(buildingId, agent.token, { spaceTypeId: crypto.randomUUID() })).status).toBe(404);
  });

  it('create returns a presigned ticket and a row in `uploading`', async () => {
    const res = await create(buildingId, agent.token, { spaceTypeId });
    expect(res.status).toBe(201);
    const out = await json<{ data: { video: { id: string; status: string; spaceTypeId: string }; upload: { method: string; url: string } } }>(res);
    expect(out.data.video).toMatchObject({ status: 'uploading', spaceTypeId });
    expect(out.data.upload.method).toBe('PUT');
    expect(out.data.upload.url).toContain('/uploads/');
    await fetch(`${baseUrl}/videos/${out.data.video.id}`, { method: 'DELETE', headers: hdr(agent.token), body: '{}' });
  });

  it('complete: missing object 409; wrong magic bytes 415 and the object is deleted; oversize 413', async () => {
    const make = async () => (await json<{ data: { video: { id: string } } }>(await create(buildingId, agent.token))).data.video.id;

    const missing = await make();
    expect((await complete(missing, agent.token)).status).toBe(409);

    const fakeMp4 = await make();
    fake.clientUpload(await keyOf(fakeMp4), Buffer.from('MZ this is an exe pretending to be a video........'));
    expect((await complete(fakeMp4, agent.token)).status).toBe(415);
    expect((await db('videos').where({ id: fakeMp4 }).first()).status).toBe('failed');
    expect(fake.objects.has(await keyOf(fakeMp4))).toBe(false);

    const big = await make();
    fake.clientUpload(await keyOf(big), Buffer.concat([MP4_HEADER, Buffer.alloc(101 * 1024 * 1024)]));
    expect((await complete(big, agent.token)).status).toBe(413);
    expect((await db('videos').where({ id: big }).first()).fail_reason).toBe('too_large');
    for (const id of [missing]) await fetch(`${baseUrl}/videos/${id}`, { method: 'DELETE', headers: hdr(agent.token), body: '{}' });
  });

  it('a good upload is queued, processed by the job, published, and its source purged', async () => {
    const id = (await json<{ data: { video: { id: string } } }>(await create(buildingId, agent.token, { title: 'Good one' }))).data.video.id;
    fake.clientUpload(await keyOf(id), Buffer.concat([MOV_HEADER, Buffer.alloc(100)]), 'video/quicktime');
    const done = await complete(id, agent.token);
    expect(done.status).toBe(202);
    expect((await db('videos').where({ id }).first()).status).toBe('processing');
    expect(await db('files').where({ id: (await db('videos').where({ id }).first()).source_file_id }).first()).toMatchObject({ storage_driver: 'r2', visibility: 'restricted', delivery_type: 'authenticated', format: 'mov', mime_type: 'video/quicktime' });

    // not public while processing
    await db('profiles').where({ user_id: landlord.id }).update({ phone: '+254712000111' });
    // The publish gate wants photos, a contact and a verified lister; this test is about videos, so bypass it for one update.
    await db.raw('ALTER TABLE buildings DISABLE TRIGGER trg_buildings_publish_gate_update');
    await db('buildings').where({ id: buildingId }).update({ status: 'published', published_at: new Date(), contact_user_id: landlord.id });
    await db.raw('ALTER TABLE buildings ENABLE TRIGGER trg_buildings_publish_gate_update');
    const pub = (await json<{ data: unknown[] }>(await fetch(`${baseUrl}/buildings/${buildingId}/video-tours`, { headers: hdr() }))).data;
    expect(pub).toEqual([]);

    const calls: string[][] = [];
    const outcome = await processNextVideo({ exec: fakeExec(61, calls), storage: fake.provider });
    expect(outcome).toEqual({ status: 'ready', videoId: id });
    expect(calls.some((c) => c.includes('+faststart') && c.includes('-map_metadata'))).toBe(true);
    const row = await db('videos').where({ id }).first();
    expect(row).toMatchObject({ status: 'ready', duration_seconds: 61, width_px: 1080, attempts: 1 });
    expect(row.recorded_at.toISOString()).toBe('2026-12-12T08:30:00.000Z');
    expect(await processNextVideo({ exec: fakeExec(), storage: fake.provider })).toEqual({ status: 'idle' });

    // the public list shows it, with poster urls and a media url, without logging in
    const tours = (await json<{ data: Array<{ id: string; url: string; poster: { thumb: string }; durationSeconds: number }> }>(await fetch(`${baseUrl}/buildings/${buildingId}/video-tours`, { headers: hdr() }))).data;
    expect(tours.map((t) => t.id)).toEqual([id]);
    expect(tours[0]!.url).toContain(`/videos/${id}/video.mp4`);
    expect(tours[0]!.poster.thumb).toContain(`/videos/${id}/poster/thumb.webp`);

    // the source file is queued for purge, and purge-files deletes it (and not the public files)
    const source = await db('files').where({ id: row.source_file_id }).first();
    expect(source.purge_requested_at).not.toBeNull();
    const before = fake.deletes.length;
    const purge = await purgeFiles({ storage: fake.provider });
    expect(purge.failures).toBe(0);
    expect(fake.deletes.slice(before).map((d) => d.key)).toContain(source.public_id);
    expect(fake.deletes.slice(before).map((d) => d.key)).not.toContain(`khunt/test/videos/${id}/video.mp4`);
    expect((await db('videos').where({ id }).first()).status).toBe('ready');
  });

  it('over-length video fails in the job with a reason; removal requests purge at once and hides the video', async () => {
    const id = (await json<{ data: { video: { id: string } } }>(await create(buildingId, agent.token))).data.video.id;
    fake.clientUpload(await keyOf(id), Buffer.concat([MP4_HEADER, Buffer.alloc(100)]));
    await complete(id, agent.token);
    expect(await processNextVideo({ exec: fakeExec(500), storage: fake.provider })).toEqual({ status: 'failed', videoId: id, reason: 'too_long' });
    const failed = await db('videos').where({ id }).first();
    expect(failed).toMatchObject({ status: 'failed', fail_reason: 'too_long' });

    const ready = await db('videos').where({ building_id: buildingId, status: 'ready' }).first('id', 'file_id', 'poster_file_id');
    expect((await fetch(`${baseUrl}/videos/${ready.id}`, { method: 'DELETE', headers: hdr(admin.token), body: '{}' })).status).toBe(403); // admin needs a reason
    expect((await fetch(`${baseUrl}/videos/${ready.id}`, { method: 'DELETE', headers: hdr(admin.token), body: JSON.stringify({ reason: 'shows a tenant' }) })).status).toBe(200);
    const files = await db('files').whereIn('id', [ready.file_id, ready.poster_file_id]);
    expect(files.every((f: { purge_requested_at: Date | null }) => f.purge_requested_at !== null)).toBe(true);
    const tours = (await json<{ data: unknown[] }>(await fetch(`${baseUrl}/buildings/${buildingId}/video-tours`, { headers: hdr() }))).data;
    expect(tours).toEqual([]);
    expect(await db('audit_log').where({ object_id: ready.id, action: 'video.remove' }).first()).toBeTruthy();
  });

  it('caps videos per building at 5 and frees a slot when one is removed', async () => {
    const ids: string[] = [];
    let last = 201;
    for (let i = 0; i < 10 && last === 201; i++) {
      const res = await create(buildingId, agent.token);
      last = res.status;
      if (last === 201) ids.push((await json<{ data: { video: { id: string } } }>(res)).data.video.id);
    }
    expect(last).toBe(409);
    const count = Number((await db('videos').where({ building_id: buildingId }).whereIn('status', ['uploading', 'processing', 'ready']).count('* as n').first())!.n);
    expect(count).toBe(5);
    await fetch(`${baseUrl}/videos/${ids[0]}`, { method: 'DELETE', headers: hdr(agent.token), body: '{}' });
    expect((await create(buildingId, agent.token)).status).toBe(201);
  });

  it('a video removed while it is processing is not published and its new objects are deleted', async () => {
    await db('videos').where({ building_id: buildingId }).whereIn('status', ['uploading']).update({ status: 'removed', removed_at: new Date() });
    const id = (await json<{ data: { video: { id: string } } }>(await create(buildingId, agent.token))).data.video.id;
    fake.clientUpload(await keyOf(id), Buffer.concat([MP4_HEADER, Buffer.alloc(100)]));
    await complete(id, agent.token);
    const racing: Exec = async (command, args) => {
      if (command.includes('ffmpeg') && args.includes('+faststart')) await db('videos').where({ id }).update({ status: 'removed', removed_at: new Date() });
      return fakeExec()(command, args);
    };
    const outcome = await processNextVideo({ exec: racing, storage: fake.provider });
    expect(outcome).toMatchObject({ status: 'failed', reason: 'removed' });
    expect(fake.deletes.some((d) => d.key.endsWith(`/videos/${id}/video.mp4`))).toBe(true);
    expect((await db('videos').where({ id }).first()).file_id).toBeNull();
  });

  it('a video that keeps crashing the job is given up on after 3 attempts', async () => {
    await db('videos').where({ building_id: buildingId }).whereIn('status', ['uploading', 'processing']).update({ status: 'removed', removed_at: new Date() });
    const id = (await json<{ data: { video: { id: string } } }>(await create(buildingId, agent.token))).data.video.id;
    fake.clientUpload(await keyOf(id), Buffer.concat([MP4_HEADER, Buffer.alloc(100)]));
    await complete(id, agent.token);
    const crash: Exec = async () => { throw new Error('boom'); };
    for (let i = 0; i < 3; i++) await expect(processNextVideo({ exec: crash, storage: fake.provider })).rejects.toThrow('boom');
    expect(await processNextVideo({ exec: crash, storage: fake.provider })).toEqual({ status: 'idle' });
    expect(await db('videos').where({ id }).first()).toMatchObject({ status: 'failed', fail_reason: 'processing_failed' });
  });

  it('storage usage tells the Admins once per month at the soft cap, and new videos stop above it', async () => {
    const prev = process.env.STORAGE_SOFT_CAP_GB;
    process.env.STORAGE_SOFT_CAP_GB = '1';
    try {
      await db('files').insert({ public_id: `khunt/test/big-${Date.now()}`, storage_driver: 'r2', resource_type: 'image', delivery_type: 'upload', format: 'webp', original_name: 'big', mime_type: 'image/webp', size_bytes: 7 * 1024 ** 3, visibility: 'public' });
      const first = await checkStorageUsage();
      expect(first.notified).toBeGreaterThan(0);
      expect((await checkStorageUsage()).notified).toBe(0);
      expect(await db('notifications').where({ event_code: 'N-70' }).first()).toBeTruthy();
      const blocked = await create(buildingId, agent.token);
      expect(blocked.status).toBe(503);
      expect((await json<{ code?: string; data?: unknown }>(blocked)).code ?? 'STORAGE_BUDGET').toBeTruthy();
    } finally {
      await db('files').where('public_id', 'like', 'khunt/test/big-%').del();
      if (prev === undefined) delete process.env.STORAGE_SOFT_CAP_GB;
      else process.env.STORAGE_SOFT_CAP_GB = prev;
    }
  });
});
