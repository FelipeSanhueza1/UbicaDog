# Arquitectura · Cómo funciona por dentro (UbicaDog)

> Dónde va cada cosa y por qué. La IA no cambia de tecnología ni de estructura sin proponerlo antes.

## La foto
Monorepo en TypeScript con tres paquetes: un **Frontend Web PWA** (`client/`), un **Backend REST + Socket.IO** (`server/`) conectado a **PostgreSQL** mediante **Prisma ORM**, y una **App Móvil React Native / Expo** (`mobile/`). Puede desplegarse separado (Vercel + Render + Supabase) o **100% unificado en un solo VPS** (Hostinger KVM / AWS) mediante `docker-compose.prod.yml`.

```text
Navegador / App Móvil → [client PWA / mobile Expo] → [Express API + Socket.IO] → [PostgreSQL (Prisma)]
                                                            ↘ [Mercado Pago / Flow.cl]
                                                            ↘ [Supabase Storage / Resend / Web Push VAPID]
                                                            ↘ [Google Maps Platform + Fallback OSM]
```

## Tecnología elegida
| Pieza | Elegido | Por qué |
| :--- | :--- | :--- |
| **Frontend Web** | React 18 + Vite 6 + TypeScript + MUI v6 | Tipado estricto, PWA rápida y sistema visual accesible con modo claro/oscuro. |
| **Mapas y GPS** | Leaflet + CartoDB + `watchPosition` + Google Places/Geocoding SDK | Mapa visual gratuito ilimitado + precisión exacta de puertas chilenas con `SessionToken`. |
| **API y Tiempo Real** | Node.js >= 20 + Express 4 + Socket.IO 4 | Baja latencia para ondas de rescate en vivo y alertas instantáneas. |
| **Base de Datos** | PostgreSQL 17 + Prisma 6 | Integridad relacional, transacciones atómicas en pagos y prevención de SQL Injection. |
| **Autenticación** | JWT (`jsonwebtoken` + `bcryptjs` + Google OAuth `idToken`) | Stateless para web y móvil con caché TTL de 30s e invalidación inmediata en servidor. |
| **Pagos Chile** | Mercado Pago Chile + Flow.cl (`HMAC-SHA256`) | Cobro directo en CLP (CuentaRUT, Webpay, Redcompra, MACH, Khipu) sin cuota fija mensual. |
| **Fotos / Correo / Push** | Supabase Storage + Resend/SendGrid + `web-push` VAPID | Todos con *fallback* automático no bloqueante si falta una variable opcional. |
| **Móvil Tiendas** | Expo SDK (EAS Build) + PWA/TWA (`manifest.json` + PNG maskable) | Permite compilar `.aab` (Google Play) e `.ipa` (App Store) en la nube sin requerir Mac físico. |

## Carpetas
```text
UbicaDog/
├── AGENTS.md                  # Reglas operativas obligatorias para agentes IA
├── ANTIGRAVITY_CONTEXT.md     # Memoria técnica e historial de ingeniería
├── Dockerfile                 # Build multi-stage unificado (Frontend + Backend)
├── docker-compose.prod.yml    # Stack todo-en-uno para Hostinger VPS / AWS
├── docs/                      # Los documentos base del proyecto y guías operativas
├── client/src/
│   ├── components/            # Piezas UI MUI v6 (Mapa, Mascotas, Pagos, InstallAppDialog)
│   ├── context/               # Sesión AuthContext resiliente y ThemeContext
│   ├── pages/                 # Vistas de ruta (MapPage, MyPetsPage, SightingsPage, Pricing, Admin)
│   ├── services/              # Clientes HTTP (api.ts), Socket.IO, GPS/Google Maps, Push
│   └── utils/                 # Compresión de fotos y ruteo inteligente a tiendas móviles
├── server/src/
│   ├── controllers/           # Adaptación HTTP, validación de entrada y códigos de estado
│   ├── services/              # Lógica pura (pagos CLP, Haversine, email, storage, auditoría)
│   ├── middleware/            # JWT auth, RBAC, cabeceras de seguridad, CORS, rate-limit, gzip
│   └── routes/                # Definición explícita de endpoints /api/*
└── mobile/                    # App React Native + Expo EAS (app.json, eas.json, src/)
```

## Reglas de convivencia
- La interfaz nunca habla directo con PostgreSQL ni calcula precios: toda regla comercial vive en `server/src/services/` y `server/src/controllers/`.
- La identidad del usuario se toma exclusivamente de `req.user` (JWT verificado), jamás de `req.body`.
- Todo servicio externo nuevo (pagos, correo, storage, mapas) se encapsula en `services/` con *timeout* y *fallback* seguro.

## Si algo se cae
- **Base de datos en reconexión**: `authMiddleware` responde `503 DATABASE_UNAVAILABLE` (nunca `401`), por lo que el cliente reintenta automáticamente sin cerrar la sesión del usuario.
- **Supabase Storage o proveedor de correo sin llave / caído**: `storageService` cae automáticamente a Data URL comprimida (`≤ 180 KB`) y `emailService` registra simulación sin bloquear el rescate.
