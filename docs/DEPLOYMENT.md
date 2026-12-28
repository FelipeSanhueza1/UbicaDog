# Despliegue · Cómo se publica (UbicaDog)

> Los pasos para sacar una versión nueva a producción y para volver atrás si algo sale mal.

## Entornos
- **Desarrollo local**: Frontend `http://localhost:5173`, API `http://localhost:5001`, PostgreSQL Docker `localhost:5432`.
- **Rama de integración (`develop`)**: Todo cambio nuevo se verifica y sube aquí primero.
- **Producción recomendada (Hostinger VPS KVM 2 — Todo en 1)**: `https://ubicadog.cl` (Caddy HTTPS → `app:5001` → `postgres:5432`).
- **Producción legacy (Vercel + Render + Supabase)**: Activa en `main` hasta completar migración DNS a Hostinger.

## Variables de entorno
- **Plantilla versionada**: [`.env.production.example`](../.env.production.example) (sin secretos).
- **Archivo real en VPS**: `.env.production` (ignorado en `.gitignore`, permisos `chmod 600`).
- **Respaldo**: Mantener copia en gestor de contraseñas (1Password / Bitwarden / iCloud Keychain).

## Publicar en Hostinger VPS (Primera vez o actualización)
1. En el computador local o CI, confirmar `server`, `client`, `mobile` y tests unitarios en verde.
2. En el VPS (Ubuntu 24.04 con Docker):
   ```bash
   git pull origin main   # o develop durante pruebas finales
   cp .env.production.example .env.production   # solo la primera vez
   nano .env.production                         # completar secretos reales
   chmod 600 .env.production
   ./scripts/deploy-hostinger.sh
   ```
3. Verificar salud:
   ```bash
   curl -fsS https://ubicadog.cl/api/health
   ```
4. Probar manualmente los recorridos críticos: login, Google Maps en `/`, registro/edición de mascota, escaneo `/p/:petId` y compra de prueba de `$990 CLP`.

## Migrar Datos desde Supabase hacia Hostinger VPS
```bash
# 1. Exportar desde Supabase (Session Pooler IPv4 :5432)
DATABASE_URL="postgresql://postgres.<REF>:<CLAVE>@aws-0-us-west-2.pooler.supabase.com:5432/postgres" ./scripts/backup-db.sh

# 2. Copiar el archivo .sql.gz al VPS y restaurar sobre ubicadog_postgres_prod
FORCE_RESTORE=true ./scripts/restore-db.sh backups/ubicadog_YYYYMMDD_HHMMSS.sql.gz
```
*(Si mantienes Supabase en paralelo, ejecuta [`server/prisma/supabase_rls.sql`](../server/prisma/supabase_rls.sql) en su SQL Editor.)*

## Respaldos Automáticos Diarios (Cron en Hostinger VPS)
```cron
0 4 * * * cd /opt/ubicadog && ./scripts/backup-db.sh >> /var/log/ubicadog-backup.log 2>&1
```

## Publicar en Google Play Store y Apple App Store (`mobile/`)
```bash
cd mobile
npm install -g eas-cli
eas login
# Configurar GOOGLE_MAPS_ANDROID_API_KEY / GOOGLE_MAPS_IOS_API_KEY como EAS Secrets
eas build --platform all --profile production
eas submit --platform all --profile production
```
Luego cargar `VITE_GOOGLE_PLAY_URL` y `VITE_APPLE_APP_STORE_URL` en `.env.production` y re-ejecutar `./scripts/deploy-hostinger.sh`.

## Si algo sale mal (Rollback rápido)
1. **Rollback de código en VPS**:
   ```bash
   git checkout <COMMIT_ESTABLE_ANTERIOR>
   ./scripts/deploy-hostinger.sh
   ```
2. **Rollback de base de datos**:
   ```bash
   ./scripts/restore-db.sh backups/ubicadog_<ULTIMO_RESPALDO_SANO>.sql.gz
   ```
3. **Fallback instantáneo de mapa**: Si Google Maps falla por cuota o dominio, `UbicaMap.tsx` cae automáticamente a OpenStreetMap/Leaflet sin caída del servicio.
