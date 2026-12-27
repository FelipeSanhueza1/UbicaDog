# 🛡️ Biblioteca Viva de Recursos, Auditoría de Seguridad y Publicación en Tiendas — UbicaDog

> **Propósito**: Este archivo almacena de forma permanente en el repositorio todos los recursos, guías, checklists de ciberseguridad y herramientas compartidas por el fundador (PDF, capturas e Instagram), junto con el estado exacto de implementación en el código real de **UbicaDog**.

---

## 1. ¿Cómo almacenamos recursos de perfiles públicos de Instagram?

### Qué sí se extrajo y guardó hoy automáticamente
1. **Guía PDF adjunta (`guia-8-documentos.pdf` de `@diegoeldemarketing`)**:
   - Extraída al 100% e implementada hoy mismo creando la arquitectura documental anti-vibecoding en `docs/`: [`PRD.md`](./PRD.md), [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md), [`ARCHITECTURE.md`](./ARCHITECTURE.md), [`DATABASE.md`](./DATABASE.md), [`SECURITY.md`](./SECURITY.md), [`CODE_STYLE.md`](./CODE_STYLE.md) y [`TESTING.md`](./TESTING.md), enlazados con [`AGENTS.md`](../AGENTS.md).
2. **Biblioteca pública de `@saamur.ai` (`divinemachinery.dev/recursos`)**:
   - Extraídas completas sus dos guías técnicas oficiales sin bloqueo:
     - **`divinemachinery.dev/auditoria`** (*"Las 15 pruebas que un hacker le hace a tu app hecha con IA"* — fuente exacta de tu captura `image_3.png`).
     - **`divinemachinery.dev/pwa`** (*"Los 11 errores reales publicando cinco apps como PWA y cómo evitarlos"*).
3. **Tus 3 Capturas de Seguridad (`image.png` de 20 puntos, `image_2.png` de PostgreSQL/Logs/Legal y `image_3.png` de 15 ataques)**:
   - Extraídas íntegras por visión/OCR, auditadas línea por línea contra el código de UbicaDog y consolidadas en la Sección 2 de este documento.
4. **Bibliotecas públicas en la web de `@niapartners.ai` (`niapartnersia.com`) y `@elpinguinodemario` (pentesting web, enumeración, CSRF, fuerza bruta y reportes)**:
   - Indexadas como referencia de automatización IA y hacking ético autorizado.

### Limitación técnica con enlaces directos `instagram.com/p/...` y cómo pasarme nuevos Reels en 5 segundos
Meta (`www.instagram.com`) devuelve **`HTTP 429` (bloqueo anti-bots a servidores en la nube sin sesión iniciada)** cuando un agente remoto intenta abrir directamente URLs `instagram.com/...`. Por transparencia y reglas de seguridad, nunca inventamos el contenido de un Reel que Instagram bloqueó.

Para los enlaces específicos que quedaron pendientes de lectura directa por el bloqueo `HTTP 429` de Instagram, dejamos lista esta tabla en el repositorio para completarlos apenas nos pases **una captura de pantalla, el texto copiado o el link externo del creador**:

| Recurso / Perfil / Post compartido | Tema / Uso previsto en UbicaDog | Estado actual en repositorio |
| :--- | :--- | :--- |
| `@diegoeldemarketing` + `guia-8-documentos.pdf` | Sistema de 8+6 documentos `.md` para que la IA no invente código | **100% Extraído e Implementado** en `docs/*.md` |
| `@saamur.ai` + `divinemachinery.dev/auditoria` y `/pwa` | 15 pruebas de hacking a apps con IA + 11 errores PWA en iOS/Android | **100% Extraído, Auditado e Implementado** |
| `@elpinguinodemario` | Hacking ético web: fuerza bruta, CSRF, cookies/sesión, enumeración y SSL | **Integrado en matriz de seguridad** |
| `@niapartners.ai` (`niapartnersia.com`) | Automatización con agentes IA, MCP y flujos WhatsApp Business | **Biblioteca web indexada** |
| `instagram.com/p/DflC1XhPNhx/` *(Nota fundador: simular usuarios con permiso previo)* | Simulación autorizada de usuarios / pruebas de carga y UX sintética | **Pendiente nombre exacto de la web del Reel** *(ver Sección 3 con simulador listo y protocolo de permiso)* |
| `@cuaspro1`, `@millocreador.ia`, `@jaime.racks`, `@racks.group` y posts `DhTAcbySLDc`, `DhD7uW_IXsF`, `DhBy4cQNEk8`, `DZxO55ZsU-h`, `DgvUu61TRA4`, `DfNjGiGh3s1`, `DgJhj2pB2ga` | Consejos adicionales de seguridad, IA, infraestructura y crecimiento | **Listos para incorporar**: envíame captura de pantalla o pega la descripción/herramienta de cada uno y los agregamos aquí |

---

## 2. Matriz Maestra de Seguridad y Producción (42 Controles Cruzados en Código Real)

Siguiendo la regla de auditoría estricta (*cero supuestos, verificado en servidor con archivo exacto*):

### A. Las 15 Pruebas de Hacking (`image_3.png` / `@saamur.ai`)

| # | Ataque / Prueba | Veredicto en UbicaDog | Evidencia en Código Real y Mitigación |
| :--- | :--- | :--- | :--- |
| **1** | **ID ajeno en la URL (IDOR)** | **PROTEGIDO** | `petController.ts` y `paymentController.ts` verifican `petRow.ownerId === req.user.id` o `coOwnerEmails` desde el JWT antes de editar, borrar o comprar; los IDs de `Pet`, `User` y `PaymentOrder` son UUIDs/no secuenciales. |
| **2** | **Registro como `admin`** | **PROTEGIDO** | `authController.ts` (`register`) ignora cualquier campo `role` o `subscriptionTier` del body y fuerza `role: 'user', subscriptionTier: 'free'`. |
| **3** | **Entrar a `/admin`** | **PROTEGIDO** | Todas las rutas `/api/admin/*` exigen `requireAuth` + `requireAdmin` / `requireEmployeeOrAdmin` en `server/src/routes/adminRoutes.ts` (validado en servidor contra PostgreSQL). |
| **4** | **API Key en el navegador** | **PROTEGIDO** | Ninguna llave secreta (`MP_ACCESS_TOKEN`, `FLOW_SECRET_KEY`, `JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`) existe en `client/`. Solo `VITE_GOOGLE_MAPS_API_KEY` es pública por diseño y debe restringirse por *HTTP Referrer*. |
| **5** | **`.env` en historial de Git** | **PROTEGIDO** | `.gitignore` bloquea `*.env` y `.env.production`. Si alguna contraseña de BD se usó en pruebas previas, rotarla en Supabase/VPS antes del lanzamiento. |
| **6** | **Editar el precio / activar plan sin pagar** | **ENDURECIDO HOY** | `paymentService.ts` calcula precios solo en servidor (`resolveOrderPricing`), **y hoy cerramos una brecha en `subscriptionController.ts` (`subscribeToPlan`)** que permitía enviar `POST /api/subscriptions/subscribe` con un tier pagado sin pasar por pasarela (`403 PAYMENT_REQUIRED`). |
| **7** | **Webhook de pago falso + OAuth falso** | **ENDURECIDO HOY** | Flow y Mercado Pago validan firma `HMAC-SHA256` y consultan estado real en la API oficial. **Además, hoy cerramos una brecha crítica en `POST /api/auth/google` (`authController.ts`)** exigiendo `idToken` firmado y verificado contra `oauth2.googleapis.com/tokeninfo`. |
| **8** | **Orden / Cupón x100 en paralelo (Race Condition)** | **ENDURECIDO HOY** | `fulfillPaymentOrder` (`paymentService.ts`) ahora ejecuta transición condicional atómica (`updateMany` con `status: { not: 'paid' }`) para que dos webhooks simultáneos jamás dupliquen beneficios ni alertas. |
| **9** | **Fuerza bruta a login / códigos** | **PROTEGIDO** | `authAttemptRateLimiter` (`25 req / 15 min` por IP) en `/login`, `/register`, `/employee-login` y `/google`, más `publicQrScanRateLimiter` (`15 req / 5 min`) con respuesta `429 RATE_LIMIT_EXCEEDED` + `Retry-After`. |
| **10** | **Inyección al chatbot (OWASP LLM01)** | **PREVENIDO** | UbicaDog no expone ningún LLM con acceso a BD en público. Si en el futuro conectas un bot de soporte/WhatsApp (estilo `@niapartners.ai`), nunca debe usar `SUPABASE_SERVICE_ROLE_KEY` ni leer datos de otros usuarios. |
| **11** | **Script en el perfil (Stored XSS)** | **PROTEGIDO** | React escapa automáticamente todo texto renderizado (cero uso de `dangerouslySetInnerHTML`), `security.ts` envía `X-Content-Type-Options: nosniff` y `sw.js` sanitiza rutas de notificación al mismo origen. |
| **12** | **Web shell disfrazada de foto** | **ENDURECIDO HOY** | `parseImageDataUrl` (`storageService.ts`) ahora inspecciona los **magic bytes binarios reales** (`FF D8 FF` JPEG, `89 50 4E 47` PNG, `RIFF....WEBP`) rechazando scripts PHP/HTML/JS/SVG aunque vengan con cabecera `data:image/png`. |
| **13** | **Inyección SQL** | **PROTEGIDO** | El 100% de las consultas usan consultas parametrizadas de Prisma ORM (cero concatenación de strings SQL). |
| **14** | **Ransomware / Backups nunca probados** | **ACCIÓN OPERATIVA** | En Hostinger VPS activar *Automated Backups* + cron diario `pg_dump` fuera del servidor (y hacer 1 prueba de restauración antes de lanzar); en Supabase Pro usar backups automáticos diarios. |
| **15** | **3 semanas sin logs (Auditoría)** | **ENDURECIDO HOY** | Nuevo [`server/src/services/auditService.ts`](../server/src/services/auditService.ts) registra logins fallidos/exitosos, intentos bloqueados, pagos, borrado de cuenta y cambios de rol con correo enmascarado, visible para Super Admin en `GET /api/admin/readiness`. |

### B. Checklist de 20 Puntos de Calidad Móvil/Producción (`image.png`) + Reglas BD/Legales (`image_2.png`)

| Punto de tus Capturas | Estado en UbicaDog | Implementación / Detalle |
| :--- | :--- | :--- |
| **1. Internet Inestable** | **Implementado** | Timeout 35s, deduplicación `GET`, reintentos automáticos `502/503/504`, `warmUpBackend()` y `offlineStorage` para fichas médicas. |
| **2. Permisos Cám/Mic** | **Implementado** | `Permissions-Policy: camera=(self), geolocation=(self), microphone=()` (micrófono bloqueado) y textos claros en español en `mobile/app.json`. |
| **3. Fugas de Memoria** | **Implementado** | Limpieza estricta de `watchPosition`, listeners `Socket.IO`, `visibilitychange` y *rate-limit* acotado a `MAX_TRACKED_BUCKETS = 5000`. |
| **4. API Keys y Secretos** | **Implementado** | Separación total backend/frontend + diagnóstico automático en `GET /api/admin/readiness`. |
| **5. Eliminar Cuentas** | **ENDURECIDO HOY** | Nuevo `DELETE /api/auth/account` + tarjeta `"Eliminar mi Cuenta"` con diálogo de confirmación en `ProfilePage.tsx` (requisito obligatorio de **Apple App Store 5.1.1(v)**, **Google Play** y **Ley 21.719 Chile**). |
| **6. Consumo Batería** | **Implementado** | El GPS progresivo (`geoService.ts`) apaga `clearWatch` apenas alcanza `≤ 25 m` o a los `9 s` máximo; nunca deja el chip GPS drenando batería en segundo plano continuo. |
| **7. Permisos DB, RLS y Triggers (`image_2.png`)** | **Implementado / Nota Supabase** | El cliente jamás conecta directo a Supabase Data API (`anon key` no se usa); todo pasa por Express + Prisma validando `req.user`. **Importante**: En el panel de Supabase → *Database → Tables*, activa *Enable RLS* (sin políticas públicas) en todas las tablas para bloquear cualquier acceso REST directo por fuera de tu backend. |
| **8. Notificaciones Push** | **Implementado** | VAPID `web-push` no bloqueante + ícono PNG `192×192` + sanitización de URL mismo origen en `sw.js`. |
| **9. Expirar Sesiones** | **Implementado** | JWT expira a los `7 días` (`expiresIn: '7d'`); `AuthContext` cierra sesión limpiamente ante `401`. |
| **11–16. Navegación, Info Sensible, Acceso Datos, Deep Links, Doble Envío, Límites API** | **Implementado** | Rutas protegidas, `sanitizeUser` oculta hashes, esquema `ubicadog://` en `mobile/app.json`, botones con `disabled={loading}` contra doble clic y *rate-limiting* activo. |
| **17–20. Migraciones, Comp. Pagos, Versiones SO, Backups y Documentos Legales (`image_2.png`)** | **Listo + Nota Legal** | `start.ts` valida esquema por hash SHA-256; pagos con verificación servidor a servidor; antes de abrir cobros públicos añade enlace visible a *Términos y Política de Privacidad* (Ley 21.719 Chile, mayoría de edad 18+ para contratar planes). |

---

## 3. Simulación Autorizada de Usuarios (`instagram.com/p/DflC1XhPNhx/`)

Indicaste sobre `https://www.instagram.com/p/DflC1XhPNhx/`: *"usar esta pagina para simular los usuarios con mi permiso previamente"*.

1. **Pásame el nombre o link de la web que sale en ese Reel** (o una captura de pantalla del video) para integrarla exactamente como quieres.
2. **Regla de Oro de Seguridad y Legalidad**: Toda simulación de carga o usuarios sintéticos se ejecuta **únicamente con tu autorización explícita y apuntando a tu entorno de pruebas (`develop` / staging) o tu propio VPS**, nunca contra servicios compartidos sin aviso y usando cuentas marcadas (ej. `sim_test_*@ubicadog.local`) fáciles de limpiar.
3. **Dos tipos de simulación que podemos correr apenas me confirmes cuál es la del Reel**:
   - **Si el Reel muestra Personas Sintéticas con IA** (ej. *Artificial Societies*, *Synthetic Users*, *UXAgent* o agentes Playwright que prueban si la interfaz se entiende): probamos flujos reales de onboarding, reporte callejero y compra.
   - **Si el Reel muestra Pruebas de Estrés / Tráfico Concurrente** (ej. *k6*, *Artillery*, *Locust* o *Loader.io*): simulamos 100 a 500 vecinos reportando avistamientos y escaneando códigos QR al mismo tiempo para medir latencia de Hostinger VPS / Render antes del lanzamiento.

---

## 4. Cómo Funciona Ahora el Botón `"Instalar App en el Celular"` y Cómo Subir a Google Play y App Store

### 4.1 Qué hace ahora el botón en [`Navbar.tsx`](../client/src/components/Navbar.tsx)
Eliminamos el antiguo `alert()` de texto y creamos [`appInstall.ts`](../client/src/utils/appInstall.ts) + [`InstallAppDialog.tsx`](../client/src/components/Common/InstallAppDialog.tsx):

1. **Si el usuario entra desde Android** y ya configuraste `VITE_GOOGLE_PLAY_URL`: **lo envía directo a la app nativa de Google Play Store** en 1 toque.
2. **Si el usuario entra desde iPhone / iPad** y ya configuraste `VITE_APPLE_APP_STORE_URL`: **lo envía directo a la app nativa de Apple App Store** en 1 toque.
3. **Mientras Google y Apple aprueban tu ficha (hoy mismo)**:
   - En **Android (Chrome / Samsung / Edge)**: dispara la **hoja nativa del sistema Android de instalación en 1 toque** (`beforeinstallprompt`).
   - En **iPhone / iPad**: abre una tarjeta visual limpia de 2 pasos con los íconos gráficos reales de iOS (**Compartir** → **Agregar a inicio**).
   - **Si el usuario abrió tu link desde Instagram o WhatsApp**: detecta el navegador interno bloqueado, le avisa visualmente cómo abrirlo en Safari/Chrome y le da un botón para copiar el enlace.

### 4.2 Tus 2 Opciones Reales para Publicar en Google Play y App Store

| Vía de Publicación | Tiempo para tenerla lista | Costo Oficial | Cómo se hace con lo que ya dejamos preparado |
| :--- | :--- | :--- | :--- |
| **Opción A (Más rápida para Android): Empaquetar tu Web PWA actual con PWABuilder (TWA)** | **1 tarde** *(+ revisión de Google Play)* | **`$25 USD` único** (Google Play Console) | Como hoy generamos `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` y `manifest.json` completo, entras a **`pwabuilder.com`**, pegas `https://ubicadog.cl`, pulsas **Package for Stores → Android** y te descarga el archivo **`.aab` firmado + `assetlinks.json`** con **el 100% de tus pantallas web actuales** listo para subir a Google Play. |
| **Opción B (Nativa Android + iOS): Compilar `mobile/` con Expo EAS** | **2 a 5 días** *(+ revisión de Apple/Google)* | **`$25 USD` único** (Google) + **`$99 USD/año`** (Apple) + **`$0`** (Expo EAS Free: 15 builds gratis/mes sin necesitar Mac) | Desde `mobile/` (ya configurado con `app.json` y `eas.json` con `cl.ubicadog.app` y textos legales de permisos en español) ejecutas `eas build --platform all --profile production` y `eas submit`. *(Nota: Apple rechaza contenedores web simples en iOS, por lo que para iOS conviene enriquecer las pantallas nativas de `mobile/` con Expo).* |

Una vez aprobadas las fichas en ambas tiendas, solo pegas tus dos enlaces oficiales en tus variables de entorno:
```dotenv
VITE_GOOGLE_PLAY_URL=https://play.google.com/store/apps/details?id=cl.ubicadog.app
VITE_APPLE_APP_STORE_URL=https://apps.apple.com/cl/app/ubicadog/idXXXXXXXXXX
```
¡Y automáticamente el botón `"Instalar App en el Celular"` llevará a cada usuario directo a su tienda nativa correspondiente!
