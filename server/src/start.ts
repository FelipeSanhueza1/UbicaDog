import { execSync } from 'child_process';
import dotenv from 'dotenv';

dotenv.config();

function validateDatabaseUrl(url?: string): void {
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

async function main() {
  validateDatabaseUrl(process.env.DATABASE_URL);

  try {
    console.log('🗄️  [Boot] Sincronizando esquema Prisma con PostgreSQL...');
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
  } catch {
    console.error(
      '❌ [Boot Error] Falló "prisma db push". Verifica en Render Environment -> DATABASE_URL que sea Session Pooler (puerto 5432) y que la contraseña no tenga caracteres especiales sin codificar.'
    );
    process.exit(1);
  }

  await import('./index.js');
}

void main();
