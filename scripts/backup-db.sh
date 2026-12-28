#!/usr/bin/env bash
set -euo pipefail

# UbicaDog — Respaldo comprimido y verificado de PostgreSQL (Hostinger VPS / Supabase)
# Uso:
#   ./scripts/backup-db.sh
#   DATABASE_URL="postgresql://..." ./scripts/backup-db.sh

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
CONTAINER_NAME="${POSTGRES_CONTAINER:-ubicadog_postgres_prod}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
TARGET_FILE="${BACKUP_DIR}/ubicadog_${TIMESTAMP}.sql.gz"

mkdir -p "$BACKUP_DIR"

if [[ -n "${DATABASE_URL:-}" ]]; then
  echo "📦 Respaldando desde DATABASE_URL hacia ${TARGET_FILE}..."
  pg_dump --no-owner --no-privileges "$DATABASE_URL" | gzip -9 > "$TARGET_FILE"
else
  if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    echo "❌ Error: el contenedor '${CONTAINER_NAME}' no está corriendo y DATABASE_URL no fue definida." >&2
    exit 1
  fi
  DB_USER="${POSTGRES_USER:-ubicadog_prod}"
  DB_NAME="${POSTGRES_DB:-ubicadog}"
  echo "📦 Respaldando contenedor ${CONTAINER_NAME} (${DB_NAME}) hacia ${TARGET_FILE}..."
  docker exec -t "$CONTAINER_NAME" pg_dump -U "$DB_USER" -d "$DB_NAME" --no-owner --no-privileges | gzip -9 > "$TARGET_FILE"
fi

# Verificar integridad real del archivo comprimido
gzip -t "$TARGET_FILE"
FILE_SIZE="$(du -h "$TARGET_FILE" | cut -f1)"
echo "✅ Respaldo verificado correctamente: ${TARGET_FILE} (${FILE_SIZE})"

# Rotar respaldos antiguos
DELETED_COUNT="$(find "$BACKUP_DIR" -type f -name 'ubicadog_*.sql.gz' -mtime +"$RETENTION_DAYS" -print -delete | wc -l | tr -d ' ')"
if [[ "$DELETED_COUNT" -gt 0 ]]; then
  echo "🧹 Rotación: se eliminaron ${DELETED_COUNT} respaldos con más de ${RETENTION_DAYS} días."
fi
