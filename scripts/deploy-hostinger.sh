#!/usr/bin/env bash
set -euo pipefail

# UbicaDog — Despliegue / Actualización Llave en Mano en Hostinger VPS (o AWS Lightsail)
# Uso: ./scripts/deploy-hostinger.sh

ENV_FILE="${ENV_FILE:-.env.production}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "❌ No se encontró '${ENV_FILE}'." >&2
  echo "   Ejecuta: cp .env.production.example ${ENV_FILE} && nano ${ENV_FILE}" >&2
  exit 1
fi

if grep -qE "CAMBIAR_POR_" "$ENV_FILE"; then
  echo "❌ Todavía quedan valores placeholder ('CAMBIAR_POR_...') en '${ENV_FILE}'." >&2
  echo "   Reemplaza POSTGRES_PASSWORD y JWT_SECRET antes de desplegar." >&2
  exit 1
fi

# Respaldo preventivo si PostgreSQL ya está corriendo
if docker ps --format '{{.Names}}' | grep -q "^ubicadog_postgres_prod$"; then
  echo "🛡️  Ejecutando respaldo preventivo antes del despliegue..."
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
  ./scripts/backup-db.sh || echo "⚠️  No se pudo completar respaldo preventivo; continuando solo bajo tu responsabilidad."
fi

echo "🚀 Construyendo y levantando UbicaDog (App + PostgreSQL + Caddy HTTPS)..."
docker compose -f docker-compose.prod.yml --profile https --env-file "$ENV_FILE" up -d --build

echo "⏳ Verificando salud de la API local en http://127.0.0.1:5001/api/health..."
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:5001/api/health; then
    echo ""
    echo "✅ UbicaDog desplegado y saludable en Hostinger VPS."
    exit 0
  fi
  sleep 2
done

echo "❌ El contenedor no respondió saludable a tiempo. Revisa los logs:" >&2
docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" logs --tail=50 app
exit 1
