# Recorridos · Qué hace el usuario, paso a paso (UbicaDog)

> Primero el camino y luego las pantallas. Así no salen pantallas sueltas que no encajan entre sí.

## 1. Reportar Mascota Callejera (Visitante o Tutor)
- **Empieza en**: `Mapa y Radar` (`/`) o botón global `"Reportar Callejero"`
- **Termina en**: Pin visible en tiempo real en `/` y listado `/sightings`
1. El usuario toca `"Reportar Callejero"` (no requiere crear cuenta).
2. Sube o toma foto (se comprime adaptativamente a `≤ 180 KB` en navegador).
3. Pulsa GPS preciso (`watchPosition`, `maximumAge: 0`, refina hasta `≤ 25 m`) o busca calle/número (Google Places con `SessionToken` / respaldo OSM).
4. Elige especie, collar y teléfono opcional, y envía `POST /api/sightings`.
5. El servidor guarda en PostgreSQL (y Supabase Storage si está configurado) y emite `sighting:new` + `radar:wave` vía `Socket.IO`.
- **Mientras carga**: Botón deshabilitado (`disabled={loading}`) con spinner.
- **Si falla**: El modal **nunca se cierra ni borra los datos**; muestra `<Alert severity="error">` para reintentar.
- **Sin conexión**: `sw.js` muestra `/offline.html` al navegar sin red; el cliente avisa si hay reconexión lenta.

## 2. Registro de Mascota, Placa QR y Activación de Radio Hogar Verde (`150 m`)
- **Empieza en**: `/my-pets`
- **Termina en**: Círculo verde `150 m` activo en `/`
1. Tutor inicia sesión o crea cuenta (`/register`).
2. Registra su mascota (`POST /api/pets/register`; Plan Free permite 1, planes pagados ilimitadas).
3. Si adquiere Placa QR (`$4.500` digital / `$7.990` física) o Plan Tutor Pro/Manada, descarga su pase QR (`POST /api/pets/:petId/confirm-qr-download`).
4. Pulsa **`"Activar radio hogar"`** (`PATCH /api/pets/:petId/toggle-home-radio`).
- **Mientras carga**: Cambio optimista en UI con reversión automática si falla el backend.
- **Si falla**: Preserva el estado anterior y muestra mensaje legible `{ code, error }`.

## 3. Escaneo de Placa QR y Alerta Automática de Fuga (`> 150 m`)
- **Empieza en**: `/p/:petId` (escaneo de cámara del collar)
- **Termina en**: Alerta urgente a todos los tutores y activación de onda roja
1. Vecino escanea QR y abre `/p/:petId` (página pública sin login).
2. Presiona `"Enviar mi ubicación"` usando GPS satelital progresivo (`≤ 25 m`) para evitar falsas alarmas dentro de casa.
3. `POST /api/pets/public/:petId/scan-alert` (protegido con *rate-limit* `15 req / 5 min`).
4. Si la distancia Haversine al hogar supera `150 m`, el servidor pasa `isLost = true`, apaga `homeRadioActive = false`, emite onda roja `Socket.IO`, envía Web Push y despacha correo urgente a dueño y `coOwnerEmails` (`Resend` / `SendGrid`).

## 4. Pago en CLP (Mercado Pago Chile / Flow.cl) sin Pérdida de Sesión
- **Empieza en**: `/pricing` o compra desde `/my-pets`
- **Termina en**: Mismo dominio con plan/placa activada y sesión intacta
1. Usuario elige **Mercado Pago Chile** o **Flow.cl** en `PaymentGatewayDialog`.
2. Backend calcula precio autoritativo en `resolveOrderPricing` (`POST /api/payments/create-checkout`).
3. Webhook servidor-a-servidor (o retorno `POST → 303 GET` de Flow) verifica firma `HMAC-SHA256` y actualiza atómicamente `PaymentOrder` (`updateMany`).
4. Usuario vuelve al mismo `window.location.origin` conservando su token JWT.

## 5. Instalación en Celular (Google Play, App Store o PWA)
- **Empieza en**: Menú lateral → `"Instalar App en el Celular"`
- **Termina en**: App instalada en pantalla de inicio o descarga nativa
1. En Android con `VITE_GOOGLE_PLAY_URL` → abre **Google Play Store**.
2. En iPhone/iPad con `VITE_APPLE_APP_STORE_URL` → abre **Apple App Store**.
3. Mientras no estén publicadas las tiendas: dispara `beforeinstallprompt` (1 toque en Android Chrome), muestra guía visual de 2 íconos (iOS Safari) o avisa salir del navegador interno de Instagram/WhatsApp.

## 6. Privacidad y Eliminación Voluntaria de Cuenta
- **Empieza en**: `/profile` (web) o tab `Mascotas` (móvil)
- **Termina en**: Sesión cerrada y borrado definitivo en cascada
1. Usuario pulsa `"Eliminar mi Cuenta"` y confirma con contraseña actual (o palabra `"ELIMINAR"` en cuentas OAuth).
2. `DELETE /api/auth/account` borra cuenta, mascotas, suscripciones y push tokens; avistamientos pasan a anónimos (`SetNull`).
3. Se registra evento enmascarado `ACCOUNT_DELETED` en `auditService`.
