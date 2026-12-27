# Base de datos · Qué datos hay (UbicaDog)

> Fuente ejecutable en [`server/prisma/schema.prisma`](../server/prisma/schema.prisma). La IA no crea tablas ni columnas fuera de este contrato sin proponerlo antes.

## Motor y Conexión
- **Motor**: PostgreSQL (`17.x` en Supabase / Docker producción `postgres:17-alpine`, `15.3` en Docker local).
- **ORM**: Prisma (`prisma-client-js`). En Supabase se conecta vía **Session Pooler IPv4 (`:5432`)**.
- **Arranque inteligente**: [`server/src/start.ts`](../server/src/start.ts) compara el hash SHA-256 de `schema.prisma` contra `SystemConfig.prisma_schema_hash` para no repetir `prisma db push` si el esquema no cambió.

## Tablas Principales

### 1. `User`
Guarda cuentas de tutores, funcionarios y administradores.
- **Clave**: `id` (`String`, UUID / prefijo `usr_`).
- **Campos clave**: `email` (`unique`), `password` (hash `bcrypt` cost 10, nullable en OAuth), `name`, `role` (`user` | `employee` | `admin`), `phone`, `avatarUrl`, `homeAddress`, `homeLatitude`, `homeLongitude`, `googleId` (`unique`), `subscriptionTier` (`free` | `pro_owner` | `pro_annual` | `family_pack` | `store_basic` | `store_premium`), `createdAt`, `updatedAt`.
- **Índices**: `@@index([email])`.

### 2. `Pet`
Guarda cada mascota registrada, su estado perimetral, su Placa QR y su ficha médica.
- **Clave**: `id` (`String`, UUID — no secuencial para evitar enumeración trivial en `/p/:petId`).
- **Relación**: `ownerId` → `User.id` (`onDelete: Cascade`).
- **Campos clave**: `name`, `species` (`dog` | `cat` | `other`), `breed`, `age`, `size`, `color`, `microchipNumber` (`unique`), `photoUrl`, `homeLatitude`, `homeLongitude`, `homeAddress`, `isLost`, `lostSince`, `lastSeenLatitude`, `lastSeenLongitude`, `rewardAmount`, `hasPurchasedPlate`, `hasPhysicalPlateOrder`, `plateShippingAddress`, `hasDownloadedQr`, `homeRadioActive`, `redAlertUntil`, `hasPurchasedFlyer`, `coOwnerEmails` (`String[]`), `vaccines`, `allergies`, `sterilized`, `medicalNotes`.
- **Índices**: `@@index([ownerId])`, `@@index([isLost])`.

### 3. `Sighting`
Guarda reportes comunitarios de mascotas vistas en la calle y alertas automáticas de escape QR.
- **Clave**: `id` (`String`, UUID).
- **Relación**: `reporterId` → `User.id` (`onDelete: SetNull`, preserva el reporte anónimo de rescate si el usuario borra su cuenta).
- **Campos clave**: `species`, `breed`, `collarStatus`, `condition`, `photoUrl`, `latitude`, `longitude`, `address`, `seenAt`, `notes`, `contactPhone`, `status` (`active` | `resolved` | `hidden`).
- **Índices**: `@@index([latitude, longitude])`, `@@index([status])`.

### 4. `PaymentOrder` y `Subscription`
Trazabilidad financiera en CLP e historial de planes activos.
- **`PaymentOrder`**: `id` (UUID), `userId` (`Cascade`), `provider` (`mercadopago` | `flow`), `productType`, `tier`, `petId`, `shippingAddress`, `amountClp` (entero autoritativo), `status` (`pending` | `paid` | `rejected` | `canceled`), `externalId`, `returnUrl`, `isSimulated`, `paidAt`. Índices en `userId`, `status`, `externalId`.
- **`Subscription`**: `id`, `userId` (`Cascade`), `tier`, `status`, `stripeSubscriptionId` (referencia externa), `currentPeriodEnd`, `priceClp`.

### 5. `PushSubscription` y `SystemConfig`
- **`PushSubscription`**: `endpoint` (`unique`), `p256dh`, `auth`, `latitude`, `longitude`, `userId` (`Cascade`).
- **`SystemConfig`**: `key` (`@id`), `value` (almacena llaves VAPID autogeneradas y hash de esquema Prisma).

### 6. `Veterinary` y `PetStore` *(pausadas en UI, conservadas en esquema)*
- Tablas listas para reactivar directorio comercial en fases posteriores sin migraciones destructivas.

## Datos Delicados y Política de Borrado
- **Contraseñas**: Solo hash `bcryptjs` (`sanitizeUser` elimina `password` antes de cualquier respuesta JSON).
- **Coordenadas de hogar**: En el perfil público `/p/:petId` solo se exponen datos de contacto de rescate, nunca contraseñas ni tokens.
- **Borrado de cuenta (`DELETE /api/auth/account`)**: Borrado real en cascada (`Cascade`) de `Pet`, `Subscription`, `PushSubscription` y `PaymentOrder` del usuario; los avistamientos callejeros pasan a `reporterId = null` (`SetNull`).
