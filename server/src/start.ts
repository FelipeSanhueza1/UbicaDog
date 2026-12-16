import { execSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { prisma } from './services/prisma.js';

dotenv.config();

const SCHEMA_HASH_CONFIG_KEY = 'prisma_schema_hash';

export function validateDatabaseUrl(url?: string): void {
  if (!url) {
    console.error('❌ [Boot Error] Falta la variable de entorno DATABASE_URL en Render o .env.');
    process.exit(1);
  }
  if (url.includes('[YOUR-PASSWORD]') || url.includes('[PASSWORD]')) {
    console.error('❌ [Boot Error] DATABASE_URL aún contiene el placeholder [YOUR-PASSWORD]. Reemplázalo por tu contraseña real de Supabase.');
    process.exit(1);
  }
  if (/db\.[a-z0-9]+\.supabase\.co/i.test(url)) {
    console.error(
      '⚠️ [Supabase / Render] Detectada URL "Direct connection" (IPv6). Render Free requiere "Session pooler" IPv4 (ej: aws-0-sa-east-1.pooler.supabase.com:5432).'
    );
  }
  if (/:6543\b/.test(url)) {
    console.error(
      '⚠️ [Supabase / Render] Detectado puerto 6543 (Transaction pooler). Cambia en Supabase Connect a "Session pooler" (puerto 5432).'
    );
  }
}

export function computePrismaSchemaHash(schemaPath?: string): string | null {
  const resolved = schemaPath || path.resolve(process.cwd(), 'prisma', 'schema.prisma');
  try {
    const content = fs.readFileSync(resolved, 'utf8');
    return crypto.createHash('sha256').update(content).digest('hex');
  } catch {
    return null;
  }
}

async function shouldPushSchema(currentHash: string | null): Promise<boolean> {
  if (process.env.SKIP_DB_PUSH_ON_BOOT === 'true') {
    return false;
  }
  if (process.env.FORCE_DB_PUSH === 'true' || !currentHash) {
    return true;
  }

  try {
    const existing = await prisma.systemConfig.findUnique({
      where: { key: SCHEMA_HASH_CONFIG_KEY },
      select: { value: true },
    });
    if (existing?.value === currentHash) {
      return false;
    }
    return true;
  } catch {
    // Table may not exist yet on first deploy -> run prisma db push
    return true;
  }
}

function getLocalPrismaCommand(): string {
  const localBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'prisma');
  if (fs.existsSync(localBin)) {
    return `"${localBin}" db push --skip-generate`;
  }
  return 'npx prisma db push --skip-generate';
}

async function main() {
  const bootStart = Date.now();
  validateDatabaseUrl(process.env.DATABASE_URL);

  const schemaHash = computePrismaSchemaHash();
  const needsPush = await shouldPushSchema(schemaHash);

  if (needsPush) {
    try {
      console.log('🗄️  [Boot] Cambios de esquema detectados; sincronizando Prisma con PostgreSQL...');
      execSync(getLocalPrismaCommand(), { stdio: 'inherit' });
      if (schemaHash) {
        await prisma.systemConfig
          .upsert({
            where: { key: SCHEMA_HASH_CONFIG_KEY },
            update: { value: schemaHash },
            create: { key: SCHEMA_HASH_CONFIG_KEY, value: schemaHash },
          })
          .catch(() => {});
      }
    } catch {
      console.error(
        '❌ [Boot Error] Falló "prisma db push". Verifica en Render Environment -> DATABASE_URL que sea Session Pooler (puerto 5432) y que la contraseña no tenga caracteres especiales sin codificar.'
      );
      process.exit(1);
    }
  } else {
    console.log(
      `⚡ [Boot] Esquema Prisma al día (${Date.now() - bootStart}ms). Omitiendo prisma db push para arranque rápido.`
    );
  }

  await import('./index.js');
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('start.js') || process.argv[1].endsWith('start.ts'));

if (isDirectRun) {
  void main();
}

