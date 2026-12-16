# 💳 Guía de Pagos Reales, Suscripciones y Diagnóstico Cloud — UbicaDog

Este documento resume la configuración de la base de datos en **Render + Supabase**, el diagnóstico histórico del cierre de sesión al pulsar **Plan Pro** (ya resuelto) y el paso a paso completo para **recibir pagos reales en pesos chilenos (CLP)** directo en tu cuenta bancaria mediante **Mercado Pago Chile** y **Flow.cl**.

---

## 1. Revisión de la Base de Datos: Render y Supabase

### ✅ Formato de `DATABASE_URL` en Render
Tu cadena de conexión en Render debe usar este formato:
```text
postgresql://postgres.[PROJECT_REF]:[TU_CLAVE]@aws-0-us-west-2.pooler.supabase.com:5432/postgres
```
- Usa el **Session Pooler (`pooler.supabase.com:5432`)**, que es compatible con **IPv4** (indispensable para el plan gratuito de Render) y soporta `prisma db push` sin bloqueos.

> [!CAUTION]
> **Recomendación de Seguridad antes de abrir la app al público**: Si alguna vez compartiste o capturaste la contraseña de la BD, entra a **Supabase → Project Settings → Database → Database password → Reset database password**, pon una clave nueva (solo letras y números) y actualízala en `DATABASE_URL` de Render.

### ✅ Logs de Inicialización de Supabase
- Los registros transitorios (`521 GET /auth/v1/health`, `relation "realtime.subscription" does not exist`, `terminating connection due to administrator command`) durante los 2 primeros minutos de creación del proyecto corresponden al arranque normal del contenedor PostgreSQL 17.
- El estado saludable final se confirma con `listening on IPv4 address "0.0.0.0", port 5432`.

---

## 2. Causa Histórica del Cierre de Sesión al Comprar Plan Pro (Ya Resuelto)

1. **Redirección a un dominio distinto (`CLIENT_URL` en Render)**:
   - Anteriormente, en modo simulación, [stripeController.ts](../server/src/controllers/stripeController.ts) redirigía a `${CLIENT_URL}/pricing?checkout_success=true`, lo que podía enviar el navegador a otro origen (ej. `localhost` u otro subdominio Vercel) donde `localStorage` no contenía `ubicadog_token`.
2. **Limpieza agresiva de token en `/api/auth/me`**:
   - Ante cualquier error transitorio de red o arranque en frío de Render, [AuthContext.tsx](../client/src/context/AuthContext.tsx) borraba el token local.
   - **Solución aplicada**: El retorno de pago siempre vuelve al **mismo `window.location.origin`** (`resolveSafeReturnUrl`) y `AuthContext.tsx` conserva caché local, desconectando únicamente ante un `401 Unauthorized` explícito.

```mermaid
sequenceDiagram
    participant U as Usuario (Navegador)
    participant V as Frontend (Vercel)
    participant R as Backend (Render)
    participant P as Pasarela de Pago (Mercado Pago / Flow)
    participant DB as Supabase (PostgreSQL)

    U->>V: Clic en "Elegir Plan Pro ($2.990)"
    V->>R: POST /api/payments/create-checkout (envía JWT + origin actual)
    R->>P: Crea orden en CLP con metadata { userId, tier }
    P-->>R: Devuelve URL oficial de pago seguro
    R-->>V: { checkoutUrl: "https://www.mercadopago.cl/checkout/..." }
    V->>P: Redirige al checkout bancario (Webpay / Tarjeta / MACH)
    U->>P: Paga con Débito, Crédito o CuentaRUT
    P->>R: Webhook POST /api/payments/webhook (Confirmación servidor a servidor)
    R->>DB: Actualiza User.subscriptionTier = 'pro_owner'
    P->>V: Regresa al MISMO dominio (/pricing?checkout_success=true)
    V->>R: GET /api/auth/me (mismo localStorage, sesión intacta)
    R-->>V: Usuario actualizado con Plan Pro activo
```

---

## 3. Cómo Recibir Pagos Reales en Chile (Plataformas, Banco y Comisiones)

Para que el dinero de las suscripciones y placas QR llegue directo a **tu cuenta bancaria en Chile en Pesos Chilenos (CLP)** y tus usuarios puedan pagar con **CuentaRUT, Redcompra (Débito), Crédito, MACH o Tenpo**:

| Pasarela | ¿Sirve con RUT Chileno directo? | Métodos que acepta para tus usuarios | Comisión aprox. por venta | ¿Cuándo llega la plata a tu banco? |
| :--- | :--- | :--- | :--- | :--- |
| **Mercado Pago Chile** *(Recomendada #1)* | **Sí** (Persona Natural con tu RUT o Empresa SpA) | Webpay Débito/Crédito, CuentaRUT Visa, MACH, Tenpo, saldo Mercado Pago | `~3,19% + IVA` (inmediato) o menor a 14 días | **Al instante** en tu app Mercado Pago y transferencia gratis a cualquier banco chileno |
| **Flow.cl** *(Muy buena opción local)* | **Sí** (Persona Natural o Empresa en Chile) | Webpay Plus (Transbank), MACH, Khipu, Servipag, Onepay | `~2,89% a 3,19% + IVA` | Depósito automático a tu cuenta bancaria en **24 a 72 hrs hábiles** |
| **Stripe** *(Pre-instalada en código)* | **No directo en Chile** (requiere empresa LLC en EE.UU.) | Tarjetas internacionales Visa/Mastercard, Apple Pay, Google Pay | `2,9% + $0,30 USD` | Solo a cuentas bancarias en EE.UU. / países habilitados |

> [!IMPORTANT]
> **Mercado Pago Chile** ([mercadopago.cl](https://www.mercadopago.cl) + la **App Mercado Pago** + [developers.mercadopago.com](https://www.mercadopago.cl/developers/es)) y **Flow.cl** ([flow.cl](https://www.flow.cl)) ya están **ambas integradas** en el selector de UbicaDog para que el usuario elija su medio preferido.

---

## 4. Experiencia de Pago Optimizada para el Usuario

1. **Sin formularios largos dentro de UbicaDog**: Al pulsar un plan o compra única, se abre [PaymentGatewayDialog.tsx](../client/src/components/Payments/PaymentGatewayDialog.tsx) para elegir entre **Mercado Pago Chile** y **Flow.cl**.
2. **Pago en segundos desde celular**: Acepta CuentaRUT, débito, crédito, MACH, Tenpo, Webpay Plus y Khipu sin exigir registro adicional al comprador.
3. **Activación por Webhook e Idempotencia**: Aunque el usuario cierre la pestaña tras pagar en su banco, el webhook confirma contra la API oficial y activa el plan o producto en Supabase automáticamente.

---

## 5. Cómo Hacer Pruebas Paso a Paso (Sin Gastar Plata Real)

1. **Crear tu Aplicación en el Panel de Desarrolladores**:
   - **Mercado Pago**: Entra a [Mercado Pago Developers → Tus integraciones](https://www.mercadopago.cl/developers/panel/app) y crea la app `UbicaDog` para obtener tu **`TEST-...`** (Sandbox) y luego **`APP_USR-...`** (Producción).
   - **Flow.cl**: Crea tu cuenta de pruebas en `sandbox.flow.cl` (y luego comercio en `www.flow.cl`) para obtener tu `FLOW_API_KEY` y `FLOW_SECRET_KEY`.
2. **Probar en Modo Sandbox con Tarjetas de Prueba**:
   - En Mercado Pago Sandbox, el nombre del titular simula cada caso:
     - Titular **`APRO`**: Simula un **pago aprobado** → verifica en Supabase que el plan o placa QR quede activo.
     - Titular **`FUND`**: Simula **fondos insuficientes** → verifica que UbicaDog muestre error sin cerrar sesión.
     - Titular **`OTHE`**: Simula **rechazo bancario general**.
3. **Pasar a Producción con 1 Prueba Real de Bajo Monto**:
   - Cambia a credenciales de producción (`APP_USR-...` en Mercado Pago y `FLOW_ENV=production` en Flow) y haz una compra real del **Afiche Automático (`$990 CLP`)** desde otro correo para confirmar el abono real.

---

## 6. Configuración Técnica Lista en Render (Mercado Pago Chile + Flow.cl)

Ambas pasarelas ya están conectadas en [paymentService.ts](../server/src/services/paymentService.ts), [paymentController.ts](../server/src/controllers/paymentController.ts), [PricingPlansPage.tsx](../client/src/pages/PricingPlansPage.tsx) y [PaymentGatewayDialog.tsx](../client/src/components/Payments/PaymentGatewayDialog.tsx).

> [!TIP]
> **Modo Demo Automático mientras sacas tus llaves**: Si todavía no agregas las variables de abajo en Render, ambas opciones (**Mercado Pago Chile** y **Flow.cl**) funcionan en **Modo Demo Seguro**: puedes elegir cualquiera de las dos, completar la prueba, regresar a la página **sin que se cierre tu sesión** y ver el plan o la placa QR activados en PostgreSQL.

Cuando tengas tus cuentas creadas en **Mercado Pago Developers** y **Flow.cl**, agrega estas variables en **Render → Environment**:

| Variable en Render | Qué pegar | Ejemplo / Valor |
| :--- | :--- | :--- |
| `MP_ACCESS_TOKEN` | Tu *Access Token* de Mercado Pago Chile (`TEST-...` para pruebas o `APP_USR-...` para cobros reales) | `TEST-48291039...` |
| `MP_WEBHOOK_SECRET` | *(Opcional)* Clave secreta de firma de Webhooks en Mercado Pago | `f9a82b...` |
| `FLOW_API_KEY` | Tu *API Key* de comercio en Flow (`sandbox.flow.cl` o `www.flow.cl`) | `4F82A19B-...` |
| `FLOW_SECRET_KEY` | Tu *Secret Key* en Flow (usada para firma criptográfica `HMAC-SHA256`) | `8c12e9f0...` |
| `FLOW_ENV` | `sandbox` mientras haces pruebas; cámbialo a `production` para cobros reales | `sandbox` o `production` |

### URLs de Webhook Automáticas
- **Mercado Pago Chile** (enviada automáticamente como `notification_url` y registrable en su panel):
  `https://[TU-BACKEND-EN-RENDER].onrender.com/api/payments/mercadopago/webhook`
- **Flow.cl** (enviadas firmadas automáticamente en cada orden como `urlConfirmation` y `urlReturn`):
  - Confirmación servidor: `https://[TU-BACKEND-EN-RENDER].onrender.com/api/payments/flow/webhook`
  - Retorno navegador (`POST -> 303 GET`): `https://[TU-BACKEND-EN-RENDER].onrender.com/api/payments/flow/return`
