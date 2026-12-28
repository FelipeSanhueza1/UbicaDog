# Decisiones · Lo que ya se decidió (UbicaDog ADR)

> Para no discutir lo mismo cada semana, ni contigo mismo ni con la IA.

## [001] Google Maps Visual + Places Autocomplete con `SessionToken` + Respaldo Leaflet · 2026-12
- **Problema**: OpenStreetMap/Nominatim presentaba imprecisión en numeraciones de pasajes y villas en Chile.
- **Elegimos**: Motor principal **Google Maps JavaScript API** (`GoogleUbicaMap.tsx`) + **Google Places Autocomplete (`SessionToken`)** + **Geocoder** en web, y `PROVIDER_GOOGLE` en `mobile/` (`react-native-maps`), con respaldo automático transparente a Leaflet + OSM si falta la llave o falla `gm_authFailure`.
- **Descartamos**: Depender solo de Nominatim o solo de Google sin fallback (riesgo de pantalla gris por cuota o error de llave).
- **Costo**: 10.000 eventos gratis/mes por cada SKU Essentials; luego `$7 USD/1.000` Dynamic Maps y `$5 USD/1.000` Geocoding / Place Details.

## [002] Despliegue Unificado en Hostinger VPS KVM 2 + Docker + Caddy HTTPS · 2026-12
- **Problema**: Vercel + Render Free + Supabase repartía logs en 3 paneles y causaba *cold-starts* de ~50 s.
- **Elegimos**: Preparar `Dockerfile`, `docker-compose.prod.yml`, `Caddyfile` y `scripts/deploy-hostinger.sh` para correr Frontend SPA + API + Socket.IO + PostgreSQL 17 + HTTPS automático en **Hostinger VPS KVM 2 (São Paulo)**.
- **Descartamos**: AWS EC2+RDS+ALB para etapa inicial (`~$40–$55 USD/mes` variable vs tarifa fija predecible).
- **Costo**: `$8.79 USD/mes` (`~$8.615 CLP/mes`) en plan 24m; renueva a `$14.99 USD/mes` (`~$14.690 CLP/mes`).

## [003] Pasarelas Chilenas Dobles (Mercado Pago Chile + Flow.cl) en CLP · 2026-12
- **Problema**: Stripe no liquida directo en cuentas bancarias chilenas.
- **Elegimos**: Selector doble con **Mercado Pago Chile** y **Flow.cl**, precios autoritativos en servidor, verificación `HMAC-SHA256` y transición atómica (`updateMany`).
- **Costo**: `$0 fijo mensual`; comisión `3,44%–3,80%` IVA incluido por venta efectiva.

## [004] Estrategia Dual de Tiendas Móviles (PWABuilder TWA + Expo EAS) · 2026-12
- **Problema**: El usuario necesitaba presencia real en Google Play y Apple App Store sin comprar un Mac.
- **Elegimos**: Unificar identificador `cl.ubicadog.app`, generar íconos oficiales `1024×1024` RGB opacos y `splash.png`, actualizar pantallas nativas en `mobile/` para **Expo EAS** (Android + iOS en la nube) y dejar `manifest.json` + `assetlinks.json` listos para **PWABuilder TWA** en Google Play.
- **Costo**: Google Play `$25 USD` único; Apple Developer `$99 USD/año`; Expo EAS Free `$0/mes` (30 builds/mes).

## [005] Core Product First (Pausar Veterinarias y Tiendas en UI) · 2026-12
- **Problema**: Mantener directorios comerciales distraía del rescate en tiempo real y multiplicaba fricción de UX.
- **Elegimos**: Concentrar web y app móvil en Mapa Radar, Reporte Callejero, Mis Mascotas + Placa QR + Radio Hogar Verde y Planes. Tablas Prisma se conservan intactas para reactivación futura.

## [006] Seguridad en Servidor (Google `idToken`, Magic-Bytes, RLS y Borrado de Cuenta) · 2026-12
- **Problema**: Auditoría de 42 controles detectó brechas potenciales en login Google, activación directa de planes, validación MIME de imágenes y requisito de borrado de cuenta de Apple/Google.
- **Elegimos**: Verificar `idToken` en servidor, bloquear planes pagados en `/subscribe` (`403`), inspeccionar *magic bytes* binarios (`JPG/PNG/WebP`), incluir script `supabase_rls.sql`, `auditService.ts` con correo enmascarado y `DELETE /api/auth/account`.
