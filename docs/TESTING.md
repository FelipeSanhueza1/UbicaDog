# Pruebas · Cómo sabemos que funciona (UbicaDog)

> Que compile no significa que funcione. Una tarea está terminada solo cuando cumple este documento y [`AGENTS.md`](../AGENTS.md).

## Los 4 recorridos críticos que no pueden fallar nunca
1. **Rescate y Reporte Callejero en Tiempo Real**: Un vecino toma foto, obtiene GPS preciso (`≤ 25 m`), publica el avistamiento y aparece al instante en el mapa y listado vía `Socket.IO`.
2. **Escaneo de Placa QR y Fuga del Radio Hogar (`150 m`)**: Al escanear `/p/:petId` fuera de los `150 m` del hogar con GPS preciso, la mascota pasa automáticamente a `isLost = true`, apaga el radio verde, proyecta la onda roja y notifica por Web Push y correo a todos sus tutores.
3. **Pago en CLP sin Pérdida de Sesión**: El tutor elige un plan o placa en Mercado Pago Chile o Flow.cl, el servidor calcula el precio real, valida el webhook de forma atómica e idempotente, y devuelve al usuario al mismo dominio manteniendo su sesión abierta.
4. **Autenticación, Privacidad y Fronteras de Seguridad**: Ningún usuario puede escalar a `admin`, activar planes pagados gratis, suplantar cuentas vía OAuth sin `idToken`, subir *web shells* disfrazadas de imagen ni modificar mascotas ajenas.

## Qué se prueba y con qué
| Tipo | Qué cubre | Herramienta |
| :--- | :--- | :--- |
| **Unitarias Backend** | Reglas comerciales, Haversine, pasarelas MP/Flow, compresión/auth cache, magic-bytes Storage, seguridad, OAuth, pagos atómicos y emails | `Vitest` (`server/src/tests/`) |
| **Unitarias Frontend** | Resiliencia API cold-starts, GPS/normalización chilena, ruteo inteligente Google Play / App Store, tema MUI v6 y `Navbar` | `Vitest` + `@testing-library/react` (`client/src/tests/`) |
| **Chequeo Estático de Tipos** | Contratos TypeScript completos en backend, web y app móvil React Native | `tsc` en `server/`, `client/` y `mobile/` |
| **Salud en Vivo** | Cabeceras HTTP de seguridad y estado de servicios | `GET /api/health` y `GET /api/admin/readiness` |

## Órdenes oficiales del monorepo
- **Tests Backend**: `cd server && npm test`
- **Tests Frontend**: `cd client && npm test`
- **Build Backend**: `cd server && npm run build`
- **Build Frontend PWA**: `cd client && npm run build`
- **Typecheck Móvil Expo**: `cd mobile && npx tsc --noEmit`
- **Verificación Integral**: `npm run check:all`

## Una tarea está hecha cuando
- [x] `server`, `client` y `mobile` compilan y pasan `tsc` sin errores.
- [x] Todos los tests unitarios de `server` y `client` pasan en verde.
- [x] Toda regla de seguridad o negocio nueva incluye su propio test unitario.
- [x] `ANTIGRAVITY_CONTEXT.md` y los documentos de `/docs` reflejan el estado real sin contradicciones.
