import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as fs from 'fs';
import * as path from 'path';

// Ensure .env is loaded even when invoked directly via `ts-node prisma/seed.ts`
if (!process.env.DATABASE_URL) {
  const envPath = path.resolve(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx === -1) continue;
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

const prisma = new PrismaClient();

async function main() {
  const eventCategories = [
    { name: 'Wedding & Marriage', slug: 'wedding-marriage', description: 'Large-scale wedding banquets and receptions' },
    { name: 'Reception & Engagement', slug: 'reception-engagement', description: 'Evening receptions, engagements, and sangeet functions' },
    { name: 'Corporate Event', slug: 'corporate-event', description: 'Conferences, annual dinners, and office catering' },
    { name: 'Birthday & Private Party', slug: 'birthday-private-party', description: 'House parties, anniversaries, and milestone celebrations' },
    { name: 'Festival & Community Feast', slug: 'festival-community-feast', description: 'Traditional community dining and festive gatherings' },
    { name: 'Outdoor Buffet & Exhibition', slug: 'outdoor-buffet-exhibition', description: 'Trade expos, outdoor buffets, and live food counters' },
  ];

  for (const cat of eventCategories) {
    await prisma.eventCategory.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, description: cat.description, isActive: true },
      create: cat,
    });
  }

  const workerCategories = [
    { name: 'Buffet Server', slug: 'buffet-server', description: 'Food service, buffet counter management, guest hospitality' },
    { name: 'Table Steward / Waiter', slug: 'table-steward', description: 'Seated dining table service and beverage serving' },
    { name: 'Live Counter Chef', slug: 'live-counter-chef', description: 'Chaat, dosa, pasta, and live grill station preparation' },
    { name: 'Kitchen Helper / Prep', slug: 'kitchen-helper', description: 'Ingredient prep, chopping, and kitchen support' },
    { name: 'Head Captain / Supervisor', slug: 'head-captain', description: 'Floor team supervision and catering service coordination' },
    { name: 'Dishwashing & Utility', slug: 'dishwashing-utility', description: 'Crockery clearing, dishwashing, and back-of-house hygiene' },
    { name: 'Welcome Drink / Mocktail Server', slug: 'beverage-server', description: 'Welcome drinks, tea/coffee, and mocktail counters' },
  ];

  for (const cat of workerCategories) {
    await prisma.workerCategory.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, description: cat.description, isActive: true },
      create: cat,
    });
  }

  // Optional Admin bootstrap from environment variables (never hardcoded secrets)
  const adminMobile = process.env.SEED_ADMIN_MOBILE;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const adminEmail = process.env.SEED_ADMIN_EMAIL || undefined;

  if (adminMobile && adminPassword) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await prisma.user.upsert({
      where: { mobileNumber: adminMobile },
      update: {},
      create: {
        role: UserRole.ADMIN,
        mobileNumber: adminMobile,
        email: adminEmail,
        passwordHash,
        isMobileVerified: true,
      },
    });
    console.log(`Seeded admin account for ${adminMobile}`);
  }

  console.log('Seeded event categories and worker categories successfully.');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

