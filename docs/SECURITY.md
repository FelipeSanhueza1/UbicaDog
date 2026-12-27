# Seguridad · Qué se protege (UbicaDog)

> Va desde el primer día. Ante la duda, la IA elige la opción más segura y lo dice. Auditoría detallada en [`docs/RECURSOS_Y_AUDITORIA_SEGURIDAD.md`](./RECURSOS_Y_AUDITORIA_SEGURIDAD.md).

## Quién entra
- **Login con**: Correo + contraseña (`bcryptjs` cost 10) o Google OAuth verificado criptográficamente en servidor (`idToken` validado contra `https://oauth2.googleapis.com/tokeninfo` y `GOOGLE_CLIENT_ID`).
- **Sesión**: Token JWT firmado (`expiresIn: '7d'`), validado en `server/src/middleware/auth.ts` con caché TTL de 30s e invalidación inmediata al cambiar rol, plan o borrar cuenta.

## Quién puede qué
| Rol | Ve | Cambia | Borra |
| :--- | :--- | :--- | :--- |
| **`admin`** | Todo el sistema, usuarios, avistamientos y `/api/admin/readiness` | Roles de usuario, moderación de reportes, broadcast oficial | Avistamientos moderados |
| **`employee`** | Estadísticas y cola de moderación de avistamientos | Moderación de avistamientos | Avistamientos inapropiados |
| **`user` (Tutor)** | Mapa público, sus propias mascotas y mascotas donde figura en `coOwnerEmails` | Solo su perfil y sus mascotas autorizadas | Sus propias mascotas y su propia cuenta (`DELETE /api/auth/account`) |
| **Visitante (sin login)** | Mapa radar público, lista de avistamientos y ficha QR pública `/p/:petId` | Puede reportar avistamiento callejero o ubicación de escaneo QR (con *rate-limit*) | Nada |

Los permisos se comprueban **siempre en el servidor** (`requireAuth`, `requireAdmin`, `requireEmployeeOrAdmin` y verificación de `ownerId` / `coOwnerEmails`). Ocultar un botón en React no protege nada.

## Secretos
- Todas las claves privadas (`JWT_SECRET`, `DATABASE_URL`, `MP_ACCESS_TOKEN`, `FLOW_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`) viven exclusivamente en variables de entorno del servidor, nunca en `client/`.
- `.gitignore` bloquea `*.env` y `.env.production`; al repositorio solo suben `.env.example` y `.env.production.example` sin secretos reales.
- La única llave pública de navegador (`VITE_GOOGLE_MAPS_API_KEY`) debe restringirse por **HTTP Referrer** (`https://ubicadog.cl/*`) y tope mensual en Google Cloud.

## Lo que entra (Validación en los Límites)
- **Coordenadas**: Validadas siempre en servidor (`-90 <= latitude <= 90`, `-180 <= longitude <= 180`).
- **Precios y Planes**: Calculados exclusivamente en `resolveOrderPricing` (`paymentService.ts`). El endpoint `/api/subscriptions/subscribe` bloquea cualquier plan con `priceClp > 0` (`403 PAYMENT_REQUIRED`).
- **Webhooks de Pago**: Verificación criptográfica `HMAC-SHA256` (`signFlowParams`, `verifyMercadoPagoWebhookSignature`) + consulta servidor a servidor a la API oficial + actualización atómica (`updateMany` `status != 'paid'`) contra condiciones de carrera.
- **Imágenes**: Límite de `5 MB`, lista blanca MIME (`image/jpeg`, `image/png`, `image/webp`) **y verificación binaria de *magic bytes*** (`FF D8 FF`, `89 50 4E 47`, `RIFF....WEBP`) en `storageService.ts` contra *web shells* o SVG con scripts.
- **Límites de tasa (*Rate Limiting*)**: `25 req / 15 min` en rutas de autenticación y `15 req / 5 min` en escaneos públicos QR (`429 RATE_LIMIT_EXCEEDED`).

## Datos personales y Auditoría (Ley 21.719 Chile & Tiendas Móviles)
- **Eliminación de cuenta in-app**: `DELETE /api/auth/account` + tarjeta en `Mi Perfil` con confirmación de contraseña o palabra `ELIMINAR`.
- **Logs de auditoría (`auditService.ts`)**: Registra eventos críticos (logins exitosos/fallidos, intentos bloqueados, cambios de rol, pagos acreditados, borrado de cuenta y *rate-limits*) enmascarando correos (`fe***@dominio.cl`) y jamás guardando contraseñas, tokens ni tarjetas.

## Antes de publicar a `main`
- [x] Ninguna ruta privada responde sin JWT válido
- [x] Ningún usuario puede editar o comprar sobre mascotas ajenas cambiando el `id` (anti-IDOR)
- [x] Registro fuerza `role: 'user'` y `subscriptionTier: 'free'` ignorando campos extra
- [x] No es posible activar planes pagados sin pasar por Mercado Pago / Flow
- [ ] En producción real: definir `JWT_SECRET` nuevo de 64 hex, `CORS_STRICT=true` y `PAYMENTS_STRICT_LIVE=true`
