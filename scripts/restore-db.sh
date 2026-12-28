#!/usr/bin/env bash
set -euo pipefail

# UbicaDog — Restauración verificada de respaldo PostgreSQL (.sql.gz)
# Uso:
#   ./scripts/restore-db.sh backups/ubicadog_20261227_120000.sql.gz
#   FORCE_RESTORE=true ./scripts/restore-db.sh backups/ubicadog_20261227_120000.sql.gz

if [[ $# -lt 1 ]]; then
  echo "Uso: $0 <ruta-al-backup.sql.gz>" >&2
  exit 1
fi

BACKUP_FILE="$1"
CONTAINER_NAME="${POSTGRES_CONTAINER:-ubicadog_postgres_prod}"

if [[ ! -f "$BACKUP_FILE" ]]; then
  echo "❌ Error: no existe el archivo '${BACKUP_FILE}'." >&2
  exit 1
fi

echo "🔍 Verificando integridad de ${BACKUP_FILE}..."
gzip -t "$BACKUP_FILE"

if [[ "${FORCE_RESTORE:-false}" != "true" ]]; then
  read -r -p "⚠️  Esto sobrescribirá tablas en la base de datos destino. Escribe 'RESTAURAR' para continuar: " CONFIRM
  if [[ "$CONFIRM" != "RESTAURAR" ]]; then
    echo "Operación cancelada."
    exit 0
  fi
fi

if [[ -n "${DATABASE_URL:-}" ]]; then
  echo "♻️  Restaurando en DATABASE_URL..."
  gunzip -c "$BACKUP_FILE" | psql "$DATABASE_URL" -v ON_ERROR_STOP=1
  psql "$DATABASE_URL" -c 'SELECT "table_name", (xpath('\''/row/cnt/text()'\'', query_to_xml(format('\''SELECT count(*) AS cnt FROM %I.%I'\'', table_schema, table_name), false, true, '\'''\'')))[1]::text::int AS row_count FROM information_schema.tables WHERE table_schema = '\''public'\'' ORDER BY table_name;'
else
  DB_USER="${POSTGRES_USER:-ubicadog_prod}"
  DB_NAME="${POSTGRES_DB:-ubicadog}"
  echo "♻️  Restaurando en contenedor ${CONTAINER_NAME} (${DB_NAME})..."
  gunzip -c "$BACKUP_FILE" | docker exec -i "$CONTAINER_NAME" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1
  docker exec -t "$CONTAINER_NAME" psql -U "$DB_USER" -d "$DB_NAME" -c 'SELECT "User", "Pet", "Sighting" FROM (SELECT (SELECT count(*) FROM "User") AS "User", (SELECT count(*) FROM "Pet") AS "Pet", (SELECT count(*) FROM "Sighting") AS "Sighting") t;'
fi

echo "✅ Restauración finalizada y verificada."
