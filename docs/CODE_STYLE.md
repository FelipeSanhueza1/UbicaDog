# Estilo de código · Cómo se escribe (UbicaDog)

> Que todo parezca escrito por el mismo equipo de ingeniería, aunque intervenga la IA.

## Lenguaje y herramientas
- **Lenguaje**: TypeScript `5.7` estricto en los 3 paquetes (`client`, `server`, `mobile`).
- **UI**: Material UI v6 (`@mui/material` + `@emotion`) con tokens de [`client/DESIGN.md`](../client/DESIGN.md).
- **Tests**: Vitest `4.1` + `@testing-library/react`.

## Nombres
| Qué | Convención | Ejemplo real en UbicaDog |
| :--- | :--- | :--- |
| **Componentes React** | `PascalCase` | `PaymentGatewayDialog.tsx`, `InstallAppDialog.tsx` |
| **Funciones y servicios** | `camelCase` | `fulfillPaymentOrder`, `getUserCoordinates` |
| **Constantes globales** | `UPPER_SNAKE_CASE` | `MAX_IMAGE_BYTES`, `ALLOWED_IMAGE_MIME_TYPES` |
| **Modelos Prisma / Enums** | `PascalCase` (campos `camelCase`) | `PaymentOrder`, `SubscriptionTier` |
| **Rutas REST API** | `kebab-case` bajo `/api/` | `/api/pets/radar-active`, `/api/payments/create-checkout` |

## Reglas
1. **Reutilizar antes de crear**: Buscar primero en `client/src/components/`, `client/src/services/` y `server/src/services/` antes de añadir utilidades nuevas.
2. **Separación estricta en Backend**:
   - `controllers/`: Validación HTTP y códigos `200/201/400/401/403/404/409/429/500/503`.
   - `services/`: Lógica de negocio pura y clientes externos con *timeout*.
   - `middleware/`: Autenticación, roles, compresión y seguridad transversal.
3. **Formato único de errores HTTP**:
   ```json
   { "code": "CODIGO_ESTABLE_EN_MAYUSCULAS", "error": "Mensaje claro en español para el usuario" }
   ```
4. **Flujo Git**: Todo desarrollo y prueba se sube a la rama `develop`. Solo se fusiona a `main` por instrucción explícita del fundador.

## Nunca
- Instalar dependencias pesadas cuando Node.js o el navegador ya ofrecen la API nativa (`crypto`, `zlib`, `fetch`).
- Cerrar un modal de formulario cuando falla una petición al backend.
- Confiar en `userId`, `role` o `price` enviados desde el navegador.
- Dejar secretos, tokens o `.env` reales en el código o historial de Git.
