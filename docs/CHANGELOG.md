# Cambios · Qué ha cambiado en cada versión (UbicaDog)

> Historial resumido por hito en la rama `develop` para contexto rápido de desarrollo y lanzamientos.

## [1.4.0] · 2026-12-27 *(Google Maps Visual + Tiendas Móviles + Migración Hostinger + 14 Docs)*
- **Nuevo**:
  - `GoogleUbicaMap.tsx`: mapa visual oficial Google Maps (`roadmap`/`hybrid` Satélite, modo claro/oscuro, `OverlayView`, halo GPS, tarjeta flotante MUI y fallback automático `gm_authFailure` → Leaflet).
  - `mobile/app.config.js` e íconos oficiales `1024×1024` RGB opacos + `splash.png` `1284×2778`, unificando `cl.ubicadog.app`.
  - Pantallas nativas actualizadas (`MapScreen` con `PROVIDER_GOOGLE` + `Socket.IO` + GPS real, `QuickReportScreen` con `expo-location`, `MyPetsScreen` con auth real y borrado de cuenta, `SubscriptionScreen` alineada a CLP).
  - Páginas legales públicas `/privacy` y `/terms` (`LegalPage.tsx`), `client/public/offline.html` y plantillas `.well-known/assetlinks.json` + `apple-app-site-association`.
  - Stack Hostinger VPS con `Caddyfile` HTTPS automático, `scripts/deploy-hostinger.sh`, `scripts/backup-db.sh`, `scripts/restore-db.sh` y `server/prisma/supabase_rls.sql`.
  - 6 documentos de crecimiento (`UX_FLOWS.md`, `API.md`, `DECISIONS.md`, `ROADMAP.md`, `DEPLOYMENT.md`, `CHANGELOG.md`).
- **Cambiado**:
  - `client/public/sw.js` actualizado a `ubicadog-static-v3` con navegación *network-first* y fallback `/offline.html` sin cachear `/api/*`.

## [1.3.0] · 2026-12-27 *(Auditoría de 42 Controles + PWA + Instalador Nativo)*
- **Nuevo**: `auditService.ts`, `DELETE /api/auth/account`, tarjeta `"Eliminar mi Cuenta"` en `ProfilePage.tsx`, `appInstall.ts`, `InstallAppDialog.tsx`, íconos PNG PWA (`180`, `192`, `512`, `maskable`) y 7 documentos base anti-vibecoding + `RECURSOS_Y_AUDITORIA_SEGURIDAD.md`.
- **Arreglado**: Verificación de `idToken` en `/api/auth/google`, bloqueo `403 PAYMENT_REQUIRED` en `/api/subscriptions/subscribe` para planes pagados, validación binaria *magic bytes* en `storageService.ts` y transición atómica `updateMany` en `fulfillPaymentOrder`.

## [1.2.0] · 2026-12-16 *(P1.2 / P2 — GPS Progresivo, Seguridad Base, Docker y Guía de Costos)*
- **Nuevo**: Refinamiento GPS `watchPosition` (`≤ 25 m`), cargador dinámico Google Places (`SessionToken`) + Geocoder, `security.ts`, correos de escape perimetral Resend/SendGrid, `/api/admin/readiness`, `Dockerfile`, `docker-compose.prod.yml`, `mobile/eas.json` y `guia_lanzamiento_costos_infraestructura_tiendas.md`.
- **Arreglado**: Falso escape perimetral al escanear QR dentro de casa (`PetPublicProfilePage.tsx`).

## [1.1.0] · 2026-12-16 *(P1.1 — Latencia y Resiliencia Cold-Start)*
- **Nuevo**: Hash SHA-256 en `start.ts`, compresión gzip nativa, caché TTL 30s + `503` resiliente en `auth.ts`, `storageService.ts` (Supabase Storage + fallback inline), `warmUpBackend()`, deduplicación `GET` y actualizaciones optimistas.
