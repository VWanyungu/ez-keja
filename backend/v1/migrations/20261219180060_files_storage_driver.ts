import type { Knex } from 'knex';
import { oneOf } from '../db/helpers.js';

// Release 2, design 04 section 1.5: which storage driver holds a file, and room for WebP photos and video.
// `public_id` keeps its name and now means "driver key": the Cloudinary public id, or the R2 key (for a photo
// the folder key, with thumb/medium/full.webp below it).
//
// The column keeps DEFAULT 'cloudinary' (the design drops it): seeds and other areas' tests insert files rows
// without naming a driver, and Cloudinary is what development uses. The files service always sets it explicitly.
const REPLACE: Record<string, { old: string; next: string }> = {
  ck_files_resource_type: { old: oneOf('resource_type', ['image', 'raw']), next: oneOf('resource_type', ['image', 'raw', 'video']) },
  ck_files_format: { old: oneOf('format', ['jpg', 'png', 'pdf']), next: oneOf('format', ['jpg', 'png', 'pdf', 'webp', 'mp4', 'mov']) },
  ck_files_mime: {
    old: oneOf('mime_type', ['image/jpeg', 'image/png', 'application/pdf']),
    next: oneOf('mime_type', ['image/jpeg', 'image/png', 'application/pdf', 'image/webp', 'video/mp4', 'video/quicktime']),
  },
};

async function setChecks(knex: Knex, which: 'old' | 'next') {
  for (const [name, exprs] of Object.entries(REPLACE)) {
    await knex.raw('ALTER TABLE files DROP CONSTRAINT ??', [name]);
    await knex.raw(`ALTER TABLE files ADD CONSTRAINT ?? CHECK (${exprs[which]})`, [name]);
  }
}

export async function up(knex: Knex): Promise<void> {
  await knex.raw("ALTER TABLE files ADD COLUMN storage_driver text NOT NULL DEFAULT 'cloudinary'");
  await knex.raw(`ALTER TABLE files ADD CONSTRAINT ck_files_storage_driver CHECK (${oneOf('storage_driver', ['cloudinary', 'r2'])})`);
  await setChecks(knex, 'next');
}

export async function down(knex: Knex): Promise<void> {
  const blocking = await knex('files')
    .where('storage_driver', '<>', 'cloudinary')
    .orWhere('resource_type', 'video')
    .orWhereIn('format', ['webp', 'mp4', 'mov'])
    .count('* as n')
    .first();
  if (Number(blocking?.n ?? 0) > 0) {
    throw new Error('Cannot roll back: files rows exist that are not Cloudinary images, PDFs or evidence.');
  }
  await setChecks(knex, 'old');
  await knex.raw('ALTER TABLE files DROP CONSTRAINT ck_files_storage_driver');
  await knex.raw('ALTER TABLE files DROP COLUMN storage_driver');
}
