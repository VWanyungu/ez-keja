import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Knex } from 'knex';
import { assetFolder, createCloudinaryClient, type CloudinaryClient } from '../lib/cloudinary.js';

// DEVELOPMENT ONLY: sample local service providers across Ngong areas for the Nearby services section.
// Requires NODE_ENV=development and SEED_DEV_SERVICES=1 (or SEED_DEV_CATALOGUE=1) so integration
// test suites (which assert baseline reference seeds) stay unaffected.
// Sample logos live in backend/seed-assets/logos and are uploaded to Cloudinary when credentials are set.
const LOGO_DIR = new URL('../../seed-assets/logos/', import.meta.url);

interface DevProviderSeed {
  name: string;
  contactName: string;
  categoryCode: 'wifi' | 'water_refill' | 'gas_refill' | 'cleaning' | 'moving';
  description: string;
  email: string;
  phone: string;
  websiteUrl: string | null;
  logoFile: string | null;
  languages: Array<'en' | 'sw'>;
  areaSlugs?: string[];
}

const EXTRA_CATEGORIES = [
  { code: 'cleaning', name_en: 'Cleaning', name_sw: 'Usafi', sort_order: 4 },
  { code: 'moving', name_en: 'Moving', name_sw: 'Uhamisho', sort_order: 5 },
];

const PROVIDERS: DevProviderSeed[] = [
  {
    name: 'FastNet Wifi',
    contactName: 'Joseph Kamau',
    categoryCode: 'wifi',
    description: 'Fibre & home Wi-Fi setup',
    email: 'info@fastnet.co.ke',
    phone: '+254722410880',
    websiteUrl: 'https://fastnet.co.ke',
    logoFile: 'fastnet-wifi.png',
    languages: ['en', 'sw'],
  },
  {
    name: 'AquaRefill',
    contactName: 'Mary Achieng',
    categoryCode: 'water_refill',
    description: '20L water refill & dispenser delivery',
    email: 'hello@aquarefill.co.ke',
    phone: '+254733218507',
    websiteUrl: 'https://aquarefill.co.ke',
    logoFile: 'aquarefill.png',
    languages: ['en', 'sw'],
  },
  {
    name: 'GasLink',
    contactName: 'Peter Mwangi',
    categoryCode: 'gas_refill',
    description: 'Same-day 6kg & 13kg cylinder delivery',
    email: 'orders@gaslink.co.ke',
    phone: '+254711902346',
    websiteUrl: null,
    logoFile: null,
    languages: ['en', 'sw'],
  },
  {
    name: 'Sparkle Home',
    contactName: 'Grace Wanjiku',
    categoryCode: 'cleaning',
    description: 'Move-in deep cleaning & laundry',
    email: 'book@sparklehome.co.ke',
    phone: '+254724612390',
    websiteUrl: 'https://sparklehome.co.ke',
    logoFile: 'sparkle-home.png',
    languages: ['en', 'sw'],
  },
  {
    name: 'Ngong Movers',
    contactName: 'David Ochieng',
    categoryCode: 'moving',
    description: 'Closed trucks, packing & careful movers',
    email: 'move@ngongmovers.co.ke',
    phone: '+254720519442',
    websiteUrl: 'https://ngongmovers.co.ke',
    logoFile: 'ngong-movers.png',
    languages: ['en', 'sw'],
  },
  {
    name: 'Ngong Fibre Co.',
    contactName: 'Brian Kiprop',
    categoryCode: 'wifi',
    description: '24hr estate fibre installation',
    email: 'support@ngongfibre.co.ke',
    phone: '+254715308711',
    websiteUrl: null,
    logoFile: null,
    languages: ['en'],
  },
  {
    name: 'PureDrop Water',
    contactName: 'Faith Mutua',
    categoryCode: 'water_refill',
    description: 'Purified mineral refills to your door',
    email: 'puredrop@ngong.co.ke',
    phone: '+254728940123',
    websiteUrl: null,
    logoFile: null,
    languages: ['sw', 'en'],
  },
  {
    name: 'Kiserian Gas Depot',
    contactName: 'Samuel Njoroge',
    categoryCode: 'gas_refill',
    description: 'Express cooking gas swaps & regulators',
    email: 'depot@kiseriangas.co.ke',
    phone: '+254721834509',
    websiteUrl: 'https://kiseriangas.co.ke',
    logoFile: 'kiserian-gas.png',
    languages: ['en', 'sw'],
  },
  {
    name: 'FreshStart Cleaners',
    contactName: 'Beatrice Atieno',
    categoryCode: 'cleaning',
    description: 'Post-renovation & weekly home cleaning',
    email: 'care@freshstart.co.ke',
    phone: '+254734712065',
    websiteUrl: null,
    logoFile: null,
    languages: ['en', 'sw'],
  },
];

function slugOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function uploadLogos(
  knex: Knex,
  storage: CloudinaryClient | null,
  adminId: string,
): Promise<Map<string, string>> {
  const logoFileIds = new Map<string, string>();
  if (!storage) return logoFileIds;

  for (const item of PROVIDERS) {
    if (!item.logoFile) continue;
    const publicId = `${assetFolder()}/seed/services/${slugOf(item.name)}`;
    const existingFile = await knex('files').where({ public_id: publicId }).first('id', 'format');
    if (existingFile && existingFile.format === 'png') {
      logoFileIds.set(item.name, existingFile.id);
      continue;
    }

    const buffer = readFileSync(fileURLToPath(new URL(item.logoFile, LOGO_DIR)));
    const asset = await storage.upload({
      publicId,
      resourceType: 'image',
      deliveryType: 'upload',
      buffer,
      mimeType: 'image/png',
      filename: item.logoFile,
    });

    const filePayload = {
      public_id: asset.publicId,
      resource_type: 'image',
      delivery_type: 'upload',
      format: 'png',
      original_name: item.logoFile,
      mime_type: 'image/png',
      size_bytes: asset.bytes,
      width_px: asset.width,
      height_px: asset.height,
      visibility: 'public',
      uploaded_by: adminId,
    };

    if (existingFile) {
      await knex('files').where({ id: existingFile.id }).update(filePayload);
      logoFileIds.set(item.name, existingFile.id);
    } else {
      const [inserted] = await knex('files').insert(filePayload).returning('id');
      logoFileIds.set(item.name, inserted.id);
    }
    console.log(`08_dev_services: uploaded logo for ${item.name} -> ${asset.publicId}`);
  }

  return logoFileIds;
}

export async function seed(knex: Knex): Promise<void> {
  const env = process.env.NODE_ENV ?? 'development';
  if (env !== 'development' || (process.env.SEED_DEV_SERVICES !== '1' && process.env.SEED_DEV_CATALOGUE !== '1')) {
    console.log('08_dev_services: skipped (set NODE_ENV=development and SEED_DEV_SERVICES=1)');
    return;
  }

  await knex('service_categories').insert(EXTRA_CATEGORIES).onConflict('code').ignore();

  const admin = await knex('auth_users').where({ email: 'admin@khunt.local' }).first('id');
  if (!admin) {
    console.log('08_dev_services: skipped (admin@khunt.local not found)');
    return;
  }

  const areas = await knex('areas').where({ is_active: true }).select('id', 'slug');
  if (areas.length === 0) {
    console.log('08_dev_services: skipped (no active areas found)');
    return;
  }

  const categories = await knex('service_categories').select('id', 'code');
  const categoryByCode = new Map(categories.map((c: { id: string; code: string }) => [c.code, c.id]));

  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  const storage =
    CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET
      ? createCloudinaryClient({
          cloudName: CLOUDINARY_CLOUD_NAME,
          apiKey: CLOUDINARY_API_KEY,
          apiSecret: CLOUDINARY_API_SECRET,
        })
      : null;
  if (!storage) {
    console.log('08_dev_services: Cloudinary is not configured; seeding services without logos');
  }
  const logoFileIds = await uploadLogos(knex, storage, admin.id);

  await knex.transaction(async (trx) => {
    for (const item of PROVIDERS) {
      const categoryId = categoryByCode.get(item.categoryCode);
      if (!categoryId) continue;

      const logoFileId = logoFileIds.get(item.name) ?? null;
      let existing = await trx('service_providers').where({ name: item.name }).first('id');
      if (!existing) {
        const [inserted] = await trx('service_providers')
          .insert({
            name: item.name,
            contact_name: item.contactName,
            category_id: categoryId,
            description: item.description,
            email: item.email,
            phone: item.phone,
            website_url: item.websiteUrl,
            logo_file_id: logoFileId,
            languages: item.languages,
            starts_on: '2026-01-01',
            ends_on: '2027-12-31',
            status: 'active',
            created_by: admin.id,
          })
          .returning('id');
        existing = inserted;
      } else {
        await trx('service_providers').where({ id: existing.id }).update({
          contact_name: item.contactName,
          description: item.description,
          email: item.email,
          phone: item.phone,
          website_url: item.websiteUrl,
          logo_file_id: logoFileId,
          languages: item.languages,
        });
      }

      const targetAreas = item.areaSlugs
        ? areas.filter((a: { id: string; slug: string }) => item.areaSlugs?.includes(a.slug))
        : areas;

      if (targetAreas.length > 0) {
        await trx('provider_areas')
          .insert(
            targetAreas.map((area: { id: string }) => ({
              provider_id: existing.id,
              area_id: area.id,
            })),
          )
          .onConflict(['provider_id', 'area_id'])
          .ignore();
      }
    }
  });
}
