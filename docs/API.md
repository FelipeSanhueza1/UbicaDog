# API · Cómo se hablan el frontend y el backend (UbicaDog)

> Contrato real verificado sobre `server/src/routes/*.ts`.

## Formato Estándar de Errores
```json
{
  "code": "CATEGORIA_ESTABLE",
  "error": "Mensaje legible en español para el usuario"
}
```
Códigos HTTP usados: `200`, `201`, `303` (retorno Flow), `400`, `401`, `403`, `404`, `409`, `429` (`RATE_LIMIT_EXCEEDED`), `500`, `503` (`DATABASE_UNAVAILABLE`).

## Rutas de Salud y Operación
| Método y Ruta | Auth | Descripción |
| :--- | :--- | :--- |
| `GET /api/ping` | Pública | Respuesta ultraligera `{ status: "PONG" }` para precalentamiento |
| `GET /api/health` | Pública | Estado de PostgreSQL, `mediaStorage` y `emailProvider` (`200` / `503`) |

## Autenticación y Perfil (`/api/auth`)
| Método y Ruta | Auth / Límite | Descripción |
| :--- | :--- | :--- |
| `POST /api/auth/register` | Pública (`25/15m`) | Crea cuenta (`role: 'user'`, `subscriptionTier: 'free'` forzados) |
| `POST /api/auth/login` | Pública (`25/15m`) | Login con correo/clave, retorna `{ user, token }` |
| `POST /api/auth/employee-login` | Pública (`25/15m`) | Login exclusivo `employee`/`admin` |
| `POST /api/auth/google` | Pública (`25/15m`) | Exige `idToken` firmado y verificado contra Google OAuth |
| `GET /api/auth/me` | JWT | Devuelve perfil actual (caché TTL 30s) |
| `PUT /api/auth/profile` | JWT | Actualiza nombre, teléfono, dirección/coords hogar, avatar y clave |
| `DELETE /api/auth/account` | JWT | Borrado definitivo en cascada (exige clave o `"ELIMINAR"`, protege único `admin`) |

## Mascotas, Radar y Placa QR (`/api/pets`)
| Método y Ruta | Auth / Límite | Descripción |
| :--- | :--- | :--- |
| `GET /api/pets/my-pets` | JWT | Lista mascotas propias y compartidas (`coOwnerEmails`) |
| `POST /api/pets/register` | JWT | Registra mascota (Free: máx. 1) |
| `PUT /api/pets/:petId` | JWT (dueño/co-tutor) | Edita ficha y coordenadas de hogar |
| `PATCH /api/pets/:petId/toggle-lost` | JWT | Alterna estado perdido / encontrada y emite onda roja |
| `GET /api/pets/:petId/qr-pass` | JWT | Devuelve datos para pase QR imprimible |
| `POST /api/pets/:petId/purchase-plate` | JWT | Registra compra de placa digital/física |
| `POST /api/pets/:petId/confirm-qr-download` | JWT | Marca `hasDownloadedQr = true` para desbloquear Radio Hogar |
| `PATCH /api/pets/:petId/toggle-home-radio` | JWT | Activa/desactiva círculo verde `150 m` |
| `POST /api/pets/:petId/red-alert` | JWT | Activa Alerta Roja 72h prioritaria |
| `POST /api/pets/:petId/unlock-flyer` | JWT | Habilita descarga de afiche automático |
| `GET /api/pets/radar-active` | Pública | Mascotas perdidas activas y radios de dispersión |
| `GET /api/pets/public/:petId` | Pública | Ficha de emergencia QR (sin contraseñas ni tokens) |
| `POST /api/pets/public/:petId/scan-alert` | Pública (`15/5m`) | Registra escaneo QR y dispara fuga automática si `> 150 m` |

## Avistamientos Callejeros (`/api/sightings`)
| Método y Ruta | Auth | Descripción |
| :--- | :--- | :--- |
| `GET /api/sightings` | Pública | Lista avistamientos activos |
| `POST /api/sightings` | Pública (+ reCAPTCHA opcional) | Crea avistamiento con foto validada por *magic bytes* y emite `Socket.IO` |
| `PATCH /api/sightings/:id/status` | JWT | Cambia estado (`active` / `resolved` / `hidden`) |

## Suscripciones y Pagos CLP (`/api/subscriptions` & `/api/payments`)
| Método y Ruta | Auth | Descripción |
| :--- | :--- | :--- |
| `GET /api/subscriptions/plans` | Pública | Catálogo de planes y beneficios |
| `GET /api/subscriptions/me` | JWT | Estado actual y límite de mascotas |
| `POST /api/subscriptions/subscribe` | JWT | Solo permite cambio a `free` (planes pagados responden `403 PAYMENT_REQUIRED` salvo `admin`) |
| `GET /api/payments/providers` | Pública | Estado de Mercado Pago Chile y Flow.cl (`production` / `sandbox` / `demo`) |
| `POST /api/payments/create-checkout` | JWT | Crea `PaymentOrder` con precio calculado en servidor |
| `POST /api/payments/orders/:orderId/verify` | JWT | Verifica estado real de una orden |
| `POST /api/payments/mercadopago/webhook` | Webhook MP | Confirmación servidor-a-servidor + `x-signature` |
| `POST /api/payments/flow/webhook` | Webhook Flow | Confirmación servidor-a-servidor `HMAC-SHA256` |
| `POST` / `GET /api/payments/flow/return` | Retorno Flow | Convierte `POST` de Flow en redirección `303 GET` al SPA |

## Notificaciones Push (`/api/notifications`) y Administración (`/api/admin`)
| Método y Ruta | Auth | Descripción |
| :--- | :--- | :--- |
| `GET /api/notifications/vapid-public-key` | Pública | Llave pública VAPID |
| `POST /api/notifications/subscribe` | Pública/JWT | Guarda suscripción Web Push y coordenadas aproximadas |
| `DELETE /api/notifications/unsubscribe` | Pública/JWT | Elimina suscripción Push |
| `POST /api/notifications/test` | JWT | Envía notificación Push de prueba al usuario |
| `GET /api/admin/stats` | `admin` / `employee` | Estadísticas operativas |
| `GET /api/admin/readiness` | `admin` | Diagnóstico de seguridad, BD, pagos, correo, storage y eventos `auditService` |
| `GET /api/admin/users` | `admin` / `employee` | Listado sanitizado de usuarios |
| `PATCH /api/admin/users/:userId/role` | `admin` | Cambio de rol con invalidación de caché JWT |
| `GET /api/admin/sightings` | `admin` / `employee` | Cola de moderación |
| `DELETE /api/admin/sightings/:id` | `admin` / `employee` | Elimina reporte moderado |
| `POST /api/admin/broadcast` | `admin` / `employee` | Emite alerta comunitaria oficial por `Socket.IO` |

*(Rutas legadas pausadas en UI: `/api/veterinaries`, `/api/stores`, `/api/stripe`.)*

## Eventos en Tiempo Real (`Socket.IO`)
- `sighting:new`: Nuevo avistamiento callejero publicado.
- `radar:wave`: Onda de alerta (`sighting`, `lost_pet`, `perimeter_escape`, `admin_broadcast`).
- `pet:updated` / `pet:home-radio:updated`: Sincronización inmediata de estado de mascota y círculo verde `150 m`.
