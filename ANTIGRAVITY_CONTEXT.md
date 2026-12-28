# 🐾 ANTIGRAVITY_CONTEXT.md — Memoria Técnica, Arquitectura y Estado del Proyecto UbicaDog

> **Última actualización**: Diciembre 2026  
> **Propósito de este documento**: Servir como fuente de verdad completa para retomar el desarrollo de **UbicaDog** en cualquier sesión de **Antigravity**, nuevo equipo o colaborador sin perder contexto arquitectónico, reglas de calidad, decisiones comerciales, configuración cloud ni pendientes priorizados.

---

## 1. Visión del Producto y Enfoque Estratégico Actual

**UbicaDog** es una plataforma web (PWA responsive mobile-first) y móvil orientada al **rescate en tiempo real, geolocalización comunitaria y protección perimetral de mascotas** en Chile y Latinoamérica.

### Decisión de Foco Actual (Core Product First)
- La aplicación está **100% concentrada en su objetivo principal**:
  1. Publicar y visualizar avistamientos de mascotas en la calle en tiempo real sobre el mapa.
  2. Registrar mascotas propias con su ubicación de hogar, ficha médica offline y **Placa Inteligente QR**.
  3. Monitorear que la mascota sigue segura en casa mediante el **Radio Hogar Verde (150m)** y activar automáticamente la **Onda Roja de Mascota Perdida** si sale del perímetro.
- **Servicios pausados en interfaz**: Los directorios de *Veterinarias* y *Tiendas de Mascotas* fueron retirados temporalmente de la barra de navegación y de las capas del mapa para no distraer del flujo principal de rescate (sus tablas y controladores permanecen intactos en el código para reactivarlos en una etapa futura).

---

## 2. Arquitectura del Monorepo y Stack Tecnológico

El repositorio está organizado como un monorepo con 3 aplicaciones y configuración unificada:

```text
UbicaDog/
├── AGENTS.md                 # Reglas obligatorias de ingeniería y calidad para agentes IA
├── ANTIGRAVITY_CONTEXT.md    # Contexto integral del proyecto (este archivo)
├── docker-compose.yml        # PostgreSQL 15.3 local para desarrollo (puerto 5432)
├── render.yaml               # Blueprint de despliegue del backend en Render
├── package.json              # Scripts globales del monorepo (dev, build, test, check:all)
├── client/                   # Frontend Web PWA (React 18 + TypeScript + Vite 6 + MUI v6)
│   ├── DESIGN.md             # Sistema de diseño visual, paleta, tipografía y ergonomía móvil
│   ├── public/sw.js          # Service Worker PWA y recepción de notificaciones Web Push
│   └── src/
│       ├── components/       # Mapa, Tarjetas de Mascotas, Modales QR/Afiche, Selector de Pagos
│       ├── context/          # AuthContext (JWT resiliente) y ThemeContext (Light/Dark)
│       ├── pages/            # MapPage, SightingsPage, MyPetsPage, PricingPlansPage, ProfilePage, Admin
│       ├── services/         # api.ts (Axios), socket.ts, geoService.ts, notificationService.ts, offlineStorage
│       └── tests/            # Tests unitarios frontend (Vitest + Testing Library)
├── server/                   # Backend API + WebSockets (Node.js >=20 + Express + TypeScript + Prisma)
│   ├── prisma/schema.prisma  # Esquema oficial PostgreSQL (Supabase / Docker)
│   └── src/
│       ├── start.ts          # Bootloader de producción (valida DATABASE_URL y omite prisma db push si schema.prisma no cambió)
│       ├── index.ts          # Servidor Express + Socket.IO + compresión gzip + /api/ping + rutas REST
│       ├── controllers/      # Validación HTTP: auth, pet, sighting, payment, subscription, notification, admin
│       ├── services/         # Lógica pura: geoService (Haversine), paymentService (MP + Flow), pushService, storageService (Supabase Storage + fallback), seed
│       ├── middleware/       # Autenticación JWT con caché TTL + 503 resiliente, compresión gzip, verificación de roles (RBAC)
│       └── tests/            # Tests unitarios backend (Vitest)
└── mobile/                   # App Móvil base (React Native + Expo SDK 58 + TypeScript)
```

### Stack Detallado
- **Frontend Web (`client/`)**: React `18.3`, TypeScript `5.7`, Vite `6`, Material UI (`@mui/material` `v6.4` + `@emotion`), `leaflet` `1.9.4` + `react-leaflet` `4.2`, `socket.io-client` `4.8`, `axios` `1.7`, HTML5 Canvas (generador de afiches PNG y compresión adaptativa de fotos de cámara).
- **Backend (`server/`)**: Node.js `>=20`, Express `4.21`, TypeScript `5.7`, Prisma ORM `6.19`, PostgreSQL (`17.x` en Supabase / `15.3` en Docker local), `socket.io` `4.8`, `web-push` `4.0` (VAPID), `bcryptjs`, `jsonwebtoken`, `crypto` nativo (`HMAC-SHA256`), `zlib` nativo (gzip), `stripe` (legado/internacional).
- **Testing y Verificación**: Vitest `4.1` + `@testing-library/react` (**74 tests unitarios pasando**: 53 en backend + 21 en frontend) + chequeo estático TypeScript en `server`, `client` y `mobile`.

---

## 3. Reglas de Operación, Diseño y Preferencias de Trabajo

> **Nota sobre directorios `.agents/` y `.gemini/`**: El proyecto no utiliza carpetas `.agents/` ni `.gemini/` dentro del repositorio; todas las reglas de agente y diseño están centralizadas y versionadas en **`AGENTS.md`** y **`client/DESIGN.md`**, complementadas por las preferencias operativas acordadas con el fundador que se listan a continuación.

### 3.1 Reglas de Ingeniería (`AGENTS.md`)
1. **Filosofía Anti-Vibecoding (Cero Supuestos)**: Todo cambio debe respetar contratos verificados entre frontend, backend y esquema Prisma.
2. **Validación en los Límites**: Validar entradas en `server/src/controllers/`, mantener lógica de negocio pura en `server/src/services/` y seguridad transversal en `server/src/middleware/`.
3. **Identidad y Seguridad**:
   - La identidad del usuario **siempre** proviene del JWT verificado en `req.user`, nunca de IDs enviados en `req.body`.
   - Las restricciones comerciales (límites del plan gratuito, requisitos del Radio Hogar, precios en CLP) se fuerzan en el backend.
4. **Errores Estructurados y Coordenadas**:
   - Formato estándar de error: `{ "code": "CATEGORIA_ESTABLE", "error": "Mensaje legible" }` con códigos HTTP exactos (`400`, `401`, `403`, `404`, `409`, `500`, `503`).
   - Validar siempre rangos geográficos: `-90 <= latitude <= 90` y `-180 <= longitude <= 180`.
5. **Definition of Done (Obligatorio antes de cerrar cualquier tarea)**:
   - Ejecutar `npm run check:all` (compila `server` con Prisma, compila `client` con `tsc && vite build`, verifica `mobile` con `npx tsc --noEmit` y corre todos los tests unitarios de `server` y `client`).
   - Verificar salud del API en `GET /api/health`.

### 3.2 Reglas de Interfaz y UX (`client/DESIGN.md`)
1. **MUI v6 Exclusivo**: No introducir Tailwind, Bootstrap ni librerías CSS externas que rompan el sistema de temas claro/oscuro (`Primary #2563EB`, `Secondary #F97316`, `Tertiary/Safe #10B981`, `Error #DC2626`, `Warning #F59E0B`, fuente `"Plus Jakarta Sans"`).
2. **Invariantes de Formularios y Modales**:
   - **Nunca cerrar un modal ni borrar datos ingresados si falla una petición**; mostrar `<Alert severity="error">` conservando el estado para reintentar.
   - Deshabilitar botones durante mutaciones (`disabled={loading}`) con indicador de carga.
   - *Soft-loading* en revalidaciones: mantener datos actuales en pantalla al refrescar sin desmontar vistas ni provocar parpadeos.
3. **Ergonomía Móvil**:
   - Área táctil mínima de **`44 × 44 CSS px`** en botones y controles interactivos.
   - Cero desbordamiento horizontal (`overflow-x`).

### 3.3 Flujo de Ramas Git y Estilo de Trabajo con el Usuario
- **Idioma**: Español claro, directo y práctico (precios y contexto adaptados a **Chile — CLP**).
- **Disciplina de Ramas (`develop` → `main`)**:
  - Todo cambio nuevo se desarrolla, prueba y sube primero a la rama **`develop`**.
  - **No hacer merge a `main`** automáticamente salvo que el usuario lo pida de forma explícita (ya que `main` despliega en vivo automáticamente en Vercel y Render).
- **Iteración Paso a Paso**: Resolver problemas en tandas acotadas y verificables, sin mezclar refactors no solicitados.

---

## 4. Decisiones Técnicas Clave y Funcionalidades Implementadas

### 4.1 Modelo de Monetización en Pesos Chilenos (CLP)
1. **Plan Gratuito (`free` — `$0`)**: Reportes callejeros ilimitados, radar en vivo y registro de hasta **1 mascota**.
2. **Placa QR Oficial (Pago único por mascota)**:
   - **Digital (`$4.500 CLP`)**: Plantilla oficial alta resolución + QR permanente (`/p/:petId`) + habilitación de Radio Hogar Verde.
   - **Física Metálica Grabada con Envío (`$7.990 CLP`)**: Guarda orden física y dirección de despacho (`hasPhysicalPlateOrder`, `plateShippingAddress`) + QR digital inmediato.
3. **Plan Tutor Pro Mensual (`pro_owner` — `$2.990 CLP/mes`) y Anual (`pro_annual` — `$24.990 CLP/año`, ahorra 3 meses)**:
   - Mascotas ilimitadas, radio estimado de búsqueda ampliado al doble (`x2`), alertas Push prioritarias a 5 km, Placas QR y Radio Hogar Verde para todas las mascotas, y Afiches Automáticos gratis.
4. **Plan Manada / Hogar Múltiple (`family_pack` — `$4.990 CLP/mes`)**:
   - Permite vincular hasta **3 tutores simultáneos** (dueño + hasta 2 correos en `Pet.coOwnerEmails`) que ven a las mascotas en su cuenta y reciben alertas simultáneas ante escape perimetral.
5. **Micro-transacciones de Emergencia (Pagos únicos)**:
   - **Pase "Alerta Roja 72 Horas" (`$1.990 CLP`)**: Destaca el pin de la mascota perdida con borde rojo pulsante en primer lugar por 72h (`redAlertUntil`) y dispara Web Push masivo a 5 km.
   - **Afiche / Flyer Automático (`$990 CLP` en Free / `$0` en planes pagados)**: Genera en el navegador un PNG vertical `1080×1920` para Historias de Instagram / Estados de WhatsApp y un cartel A4 imprimible con QR y tiras recortables de teléfono (`PetFlyerDialog.tsx`).

### 4.2 Radio Hogar Verde (`"Activar radio hogar"`) y Paso Automático a Mascota Perdida
- **Requisitos estrictos de dominio**: Solo disponible si `(tienePlanPagado || hasPurchasedPlate) && hasDownloadedQr === true && !isLost`.
- Cuando el usuario paga y descarga/imprime su QR (`POST /api/pets/:petId/confirm-qr-download`), se desbloquea el botón **`"Activar radio hogar"`** tanto en la tarjeta de `Mis Mascotas` como en el panel `Radar en Vivo` del mapa.
- Al activarlo (`homeRadioActive = true`), se proyecta un **círculo verde de 150 metros** sobre las coordenadas del hogar indicando que la mascota sigue en casa.
- **Automatización de Fuga**: Si un vecino escanea el QR de la mascota fuera de los `150m` (`POST /api/pets/public/:petId/scan-alert`), el servidor pasa automáticamente la mascota a **`isLost = true`**, **apaga el radar verde (`homeRadioActive = false`)**, enciende la onda roja de mascota perdida en tiempo real vía Socket.IO y envía notificaciones Push de emergencia.

### 4.3 Pasarelas de Pago Chilenas (`Mercado Pago Chile` + `Flow.cl`) y Persistencia de Sesión
- **Selector Doble (`PaymentGatewayDialog.tsx`)**: El usuario elige libremente entre **Mercado Pago Chile** (CuentaRUT, Webpay Débito/Crédito, MACH, Tenpo, saldo MP) y **Flow.cl** (Webpay Plus Transbank, Redcompra, Khipu, Servipag) tanto para suscripciones como para compras únicas.
- **Tabla `PaymentOrder` en PostgreSQL**: Registra cada orden con precios autoritativos calculados en el servidor (`paymentService.ts`) y cumplimiento idempotente (`fulfillPaymentOrder`).
- **Flow.cl `POST` → `303 GET`**: Flow redirige al navegador del comprador mediante un `POST` `application/x-www-form-urlencoded` a `urlReturn`. El endpoint `/api/payments/flow/return` intercepta ese `POST`, valida la firma `HMAC-SHA256` contra `/payment/getStatus` (`status === 2`) y redirige con **`303 See Other`** (`GET`) hacia la ruta exacta del SPA en Vercel.
- **Preservación de Sesión (`resolveSafeReturnUrl` + `AuthContext.tsx`)**: El retorno siempre vuelve al mismo `window.location.origin` donde está almacenado `ubicadog_token`, y `AuthContext` mantiene caché de usuario (`ubicadog_user_cache`), cerrando sesión únicamente si `/api/auth/me` responde `401` real (nunca por demoras de arranque de Render).
- **Modo Demo Seguro**: Mientras no se definan credenciales reales en Render (y `PAYMENTS_STRICT_LIVE !== 'true'`), ambas pasarelas permiten completar el flujo en modo demostración actualizando PostgreSQL sin desconectar la sesión.

---

## 5. Infraestructura de Despliegue y Respaldo Seguro de `.env`

### 5.1 Arquitectura en la Nube Actual
| Capa | Plataforma | Configuración Principal |
| :--- | :--- | :--- |
| **Frontend Web** | **Vercel** | Rama `main`, directorio raíz `client`, comando `npm run build`, salida `dist`. |
| **Backend API + WS** | **Render** (Web Service) | Rama `main`, `rootDir: server`, build: `npm install --include=dev && npm run build`, start: `npm start` (`node dist/start.js`), healthcheck: `/api/health`. |
| **Base de Datos** | **Supabase** (PostgreSQL 17) | Conectada obligatoriamente mediante **Session Pooler IPv4 (puerto `5432`)** (`aws-0-us-west-2.pooler.supabase.com:5432`) para compatibilidad con Render Free y `prisma db push`. |
| **BD Desarrollo Local** | **Docker Compose** | Contenedor `ubicadog_db` (`postgres:15.3`) en `localhost:5432`. |

### 5.2 Respaldo Seguro de Variables de Entorno (NO subir `.env` a GitHub)
Los archivos `.env` reales (`server/.env`, `client/.env`) están bloqueados en `.gitignore` (`*.env`). Debes mantener una copia respaldada en tu **gestor de contraseñas (1Password, Bitwarden, iCloud Keychain) o nota cifrada** con las siguientes llaves para Render y Vercel:

#### Variables de Backend (`server/.env` / Render → *Environment*)
```dotenv
PORT=5001
NODE_ENV=production

# Seguridad JWT (cadena aleatoria larga, ej: openssl rand -hex 32)
JWT_SECRET=<RESPALDAR_EN_GESTOR_SEGURO>

# URL principal del Frontend en Vercel
CLIENT_URL=https://<TU_DOMINIO_VERCEL>.vercel.app

# PostgreSQL en Supabase (Usar SIEMPRE Session Pooler IPv4 en puerto 5432)
DATABASE_URL=postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@aws-0-us-west-2.pooler.supabase.com:5432/postgres

# Pasarela 1: Mercado Pago Chile (TEST-... para Sandbox o APP_USR-... para Producción)
MP_ACCESS_TOKEN=<RESPALDAR_EN_GESTOR_SEGURO>
MP_WEBHOOK_SECRET=<OPCIONAL_FIRMA_WEBHOOK_MP>

# Pasarela 2: Flow.cl (FLOW_ENV=sandbox o FLOW_ENV=production)
FLOW_API_KEY=<RESPALDAR_EN_GESTOR_SEGURO>
FLOW_SECRET_KEY=<RESPALDAR_EN_GESTOR_SEGURO>
FLOW_ENV=sandbox

# Llaves VAPID Web Push (si no se definen, el servidor las autogenera y persiste en tabla SystemConfig)
VAPID_PUBLIC_KEY=<OPCIONAL>
VAPID_PRIVATE_KEY=<OPCIONAL>
VAPID_SUBJECT=mailto:soporte@ubicadog.com

# Correo Transaccional (Resend recomendado o SendGrid; si no hay llaves, simula en consola)
RESEND_API_KEY=<OPCIONAL_O_PROD>
SENDGRID_API_KEY=<OPCIONAL_O_PROD>
EMAIL_FROM="UbicaDog <contacto@ubicadog.cl>"

# Seguridad y Despliegue Unificado (Hostinger VPS / AWS / Docker)
CORS_STRICT=false
CORS_ALLOWED_ORIGINS=<OPCIONAL_SEPARADO_POR_COMAS>
SERVE_STATIC_CLIENT=false

# Almacenamiento CDN de fotos en Supabase Storage (opcional; si falta, usa fallback inline comprimido)
SUPABASE_URL=https://<PROJECT_REF>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<RESPALDAR_EN_GESTOR_SEGURO>
SUPABASE_STORAGE_BUCKET=ubicadog-media

# Opcionales adicionales
RECAPTCHA_SECRET_KEY=<OPCIONAL>
STRIPE_SECRET_KEY=<OPCIONAL>
STRIPE_WEBHOOK_SECRET=<OPCIONAL>
```

#### Variables de Frontend (`client/.env` / Vercel → *Environment Variables*)
```dotenv
# En modo unificado (Hostinger VPS / Docker), pueden omitirse y el cliente usa automáticamente el mismo origen
VITE_API_URL=https://<TU_SERVICIO_RENDER>.onrender.com/api
VITE_SOCKET_URL=https://<TU_SERVICIO_RENDER>.onrender.com
# Al definir esta llave, geoService activa automáticamente Google Places Autocomplete (con SessionToken) + Google Geocoder:
VITE_GOOGLE_MAPS_API_KEY=<OPCIONAL_RESTRINGIDA_POR_HTTP_REFERRER>
```

---

## 6. Errores y Problemas Históricos Ya Resueltos

1. **Pérdida de usuarios registrados y datos al reiniciarse Render**:
   - *Causa*: El prototipo inicial almacenaba datos en memoria/JSON efímero del contenedor de Render.
   - *Solución*: Migración completa a **PostgreSQL + Prisma ORM** alojado en Supabase, con sincronización automática de esquema en `server/src/start.ts`.
2. **Fallo de despliegue en Render (`Deploy failed` con Prisma y Supabase)**:
   - *Causa*: Render en `NODE_ENV=production` omitía `devDependencies` (`typescript`, `@types/*`) o recibía URLs IPv6 directas (`db.<ref>.supabase.co`) incompatibles con Render Free.
   - *Solución*: Build configurado con `npm install --include=dev && npm run build`, conexión por **Supabase Session Pooler IPv4 (`:5432`)** y validador de diagnóstico temprano en `start.ts`.
3. **Cierre de sesión inesperado al intentar comprar el Plan Pro**:
   - *Causa*: En modo sin llaves, el backend redirigía usando `CLIENT_URL` (`http://localhost:5173` u otro subdominio distinto al abierto), cambiando de origen donde `localStorage` no tenía `ubicadog_token`, y `AuthContext` borraba el token ante cualquier error de red.
   - *Solución*: `resolveSafeReturnUrl` devuelve siempre al `window.location.origin` exacto del navegador; `AuthContext` guarda caché local y solo invalida sesión ante un `401` explícito.
4. **Fotos de mascotas recortadas en Avistamientos y Mis Mascotas**:
   - *Causa*: `CardMedia` con `object-fit: cover` y altura fija cortaba cabezas y patas en fotos verticales.
   - *Solución*: Nuevo componente `PetPhotoFrame.tsx` con `object-fit: contain`, fondo ambiental desenfocado adaptable y visor a pantalla completa al tocar.
5. **Globo "Radar en Vivo" en celular tapaba los botones `+`/`-` de zoom y ocupaba demasiado mapa**:
   - *Solución*: En vista móvil (`xs`), se posicionó debajo de los botones de zoom (`top: 88px, left: 10px`), se implementó compresión horizontal de **derecha a izquierda** dejando visible **únicamente el símbolo de alerta (`44×44 px`)** al minimizar, y se simplificaron los radios a **`1 km`, `3 km`, `5 km` y `10 km`**.
6. **Avistamientos nuevos requerían recargar página y campana mostraba "2 alertas" fantasmas**:
   - *Solución*: Inyección inmediata vía estado local + Socket.IO (`sighting:new` y `radar:wave`) y eliminación del contador estático en `Navbar.tsx`.
7. **Seguridad de Super Administrador y limpieza de datos demo**:
   - *Solución*: Se eliminó el botón público `"Personal"`, se limpiaron avistamientos/tiendas de prueba y se protegió `/admin` exclusivamente con control de rol `admin` en JWT y middleware backend.
8. **Lentitud y errores intermitentes al guardar/actualizar datos (P1.1)**:
   - *Causa*: `start.ts` ejecutaba `npx prisma db push` en cada despertar en frío de Render; `authMiddleware` consultaba PostgreSQL en cada request sin caché y convertía errores transitorios de BD en `401`; no había compresión gzip ni reintentos/precalentamiento en el cliente; `EditPetDialog` y `ProfilePage` reenviaban fotos Base64 sin cambios y cada mutación disparaba un `GET` completo redundante.
   - *Solución*: `start.ts` omite `prisma db push` cuando el hash SHA-256 de `schema.prisma` no cambió; `authMiddleware` añade caché TTL (30s) con invalidación y `503 DATABASE_UNAVAILABLE` ante reconexiones; compresión gzip nativa (`compression.ts`); `storageService.ts` listo para **Supabase Storage** con *fallback* automático; consultas Prisma paralelizadas y Web Push no bloqueante; cliente con `warmUpBackend()` (`/api/ping`), deduplicación `GET`, reintentos seguros, compresión adaptativa y estado optimista.
9. **Precisión de GPS en navegador, falsas alarmas de escaneo QR y exactitud de direcciones (P1.2)**:
   - *Causa*: `getCurrentPosition` con `maximumAge: 15000` (y sin `enableHighAccuracy` en `PetPublicProfilePage`) aceptaba lecturas en caché de antena/IP con error de 500–2000 m, pudiendo disparar falsas fugas del Radio Hogar de 150 m.
   - *Solución*: `getUserCoordinates` en `geoService.ts` usa `watchPosition` progresivo (`maximumAge: 0, enableHighAccuracy: true`) refinando hasta `<= 25m`, halo de precisión en `UbicaMap.tsx`, avisos claros de señal (`±Xm`) e instrucciones iOS/Android, normalización de abreviaturas de calles chilenas (`Av.`, `Pje.`, `Gral.`) e integración automática con **Google Maps Platform** (`Places Autocomplete` + `SessionToken` para ahorro de 75% en facturación + `Geocoder` exacto a techo) al configurar `VITE_GOOGLE_MAPS_API_KEY`.
10. **Preparación Técnica P2/P3 (Seguridad Base, Correos de Fuga, Docker Todo-en-Uno Hostinger/AWS y Stores Móviles)**:
   - *Implementado*: Cabeceras HTTP de seguridad, CORS estricto opcional y *rate-limiting* contra fuerza bruta/spam QR (`server/src/middleware/security.ts`); soporte **Resend** + **SendGrid** y correo urgente de fuga perimetral a todos los tutores del Plan Manada (`emailService.ts`); diagnóstico `GET /api/admin/readiness`; `Dockerfile` + `docker-compose.prod.yml` + `.env.production.example` para correr todo el monorepo unificado en **Hostinger KVM VPS** o **AWS**; y `mobile/eas.json` + permisos oficiales en `mobile/app.json` listos para **Apple App Store** y **Google Play Store**.
11. **Auditoría de 42 Controles de Seguridad, Arquitectura Documental `docs/` y Redirección Inteligente a Tiendas Móviles**:
   - *Seguridad endurecida*: Verificación obligatoria de `idToken` firmado por Google OAuth en `POST /api/auth/google` (`authController.ts`); bloqueo de activación gratuita de planes pagados en `POST /api/subscriptions/subscribe` (`subscriptionController.ts`); inspección binaria de *magic bytes* (`JPG/PNG/WebP`) contra *web shells* disfrazadas en `storageService.ts`; protección atómica `updateMany` contra condiciones de carrera en `fulfillPaymentOrder` (`paymentService.ts`); eliminación de cuenta in-app (`DELETE /api/auth/account` + `ProfilePage.tsx`) exigida por Apple/Google y Ley 21.719; y auditoría estructurada con email enmascarado en `auditService.ts`.
   - *Documentación Anti-Vibecoding y Lista Viva de Recursos*: Creados `docs/PRD.md`, `docs/DESIGN_SYSTEM.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/CODE_STYLE.md`, `docs/TESTING.md` y `docs/RECURSOS_Y_AUDITORIA_SEGURIDAD.md`.
   - *Instalación Móvil Intuitiva*: `Navbar.tsx` + `appInstall.ts` + `InstallAppDialog.tsx` redirigen directo a **Google Play** (Android) y **App Store** (iOS) al definir `VITE_GOOGLE_PLAY_URL` / `VITE_APPLE_APP_STORE_URL`, o muestran instalación nativa en 1 toque / guía visual con detección de navegadores internos de Instagram y WhatsApp, junto con íconos PNG oficiales (`180px`, `192px`, `512px`, `maskable`) listos para **PWABuilder / TWA** y **iOS**.
12. **Google Maps Visual Completo, App Móvil Store-Ready (`cl.ubicadog.app`), Paquete Hostinger + Caddy y 14 Documentos Oficiales**:
   - *Google Maps Visual*: Nuevo `GoogleUbicaMap.tsx` (modo claro/oscuro, Satélite, `OverlayView`, halo GPS, tarjeta flotante MUI) integrado en `UbicaMap.tsx` con `resolveMapEngine` y respaldo automático `gm_authFailure` → Leaflet.
   - *App Móvil para Tiendas*: Identificador unificado `cl.ubicadog.app`, `mobile/app.config.js` con inyección segura de llaves Google Maps SDK, íconos PNG oficiales RGB opacos (`1024×1024` y `splash.png` `1284×2778`), pantallas nativas actualizadas (`MapScreen` con `PROVIDER_GOOGLE` + GPS + `Socket.IO`, `QuickReportScreen` con `expo-location`, `MyPetsScreen` con login/borrado de cuenta, `SubscriptionScreen` en CLP) y plantillas `.well-known/assetlinks.json` + `apple-app-site-association`.
   - *Legal, Offline, RLS y Hostinger VPS*: Páginas `/privacy` y `/terms` (`LegalPage.tsx`), `offline.html` + `sw.js` v3 (*network-first* sin cachear `/api/*`), `server/prisma/supabase_rls.sql`, `Caddyfile` HTTPS automático, `scripts/deploy-hostinger.sh`, `scripts/backup-db.sh`, `scripts/restore-db.sh`, y los 6 documentos de crecimiento (`UX_FLOWS.md`, `API.md`, `DECISIONS.md`, `ROADMAP.md`, `DEPLOYMENT.md`, `CHANGELOG.md`).

---

## 7. Próximos Pasos Operativos y de Lanzamiento (Checklist de Salida a Producción)

Con toda la ingeniería de código, auditoría de seguridad y preparación móvil probada en la rama `develop`:

1. **Ampliación Continua de `docs/RECURSOS_Y_AUDITORIA_SEGURIDAD.md` y Simulación Autorizada de Usuarios**:
   - Incorporar capturas o enlaces externos de nuevos Reels que comparta el fundador (incluyendo el nombre de la herramienta del Reel `DflC1XhPNhx` para simular usuarios en entorno autorizado).
2. **Activación de Infraestructura Definitiva, RLS y Llaves de Producción**:
   - Activar *Enable RLS* en las tablas del panel de Supabase (o migrar todo unificado a **Hostinger VPS KVM 2** con `docker-compose.prod.yml`), rotar clave de PostgreSQL, definir `JWT_SECRET` de 64 hex, `CORS_STRICT=true` y `PAYMENTS_STRICT_LIVE=true`.
   - Cargar `VITE_GOOGLE_MAPS_API_KEY`, `MP_ACCESS_TOKEN` / `FLOW_API_KEY` + `FLOW_SECRET_KEY` y `RESEND_API_KEY`.
3. **Publicación en Google Play y Apple App Store**:
   - Generar `.aab` para Google Play (vía **PWABuilder** sobre la PWA actual o **Expo EAS**) e `.ipa` para Apple App Store (**Expo EAS**), y cargar `VITE_GOOGLE_PLAY_URL` y `VITE_APPLE_APP_STORE_URL`.

