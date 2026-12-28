# 🚀 Guía Maestra de Lanzamiento, Costos Cloud, Google Maps, Pagos y Tiendas Móviles — UbicaDog

> **Referencia de precios**: Diciembre 2026 (tasa referencial `1 USD ≈ 980 CLP`).  
> **Estado técnico en rama `develop`**: Todas las integraciones descritas en esta guía ya están programadas, probadas (**64 tests unitarios pasando**) y listas para activarse mediante variables de entorno sin reescribir código.

---

## 1. Resumen Ejecutivo: ¿Cuánto cuesta operar UbicaDog al mes?

| Concepto / Servicio | Etapa 1: Lanzamiento Lean (0 a 1.500 usuarios) | Etapa 2: Monorepo Todo-en-Uno Hostinger VPS (Recomendada) | Etapa 3: Escala AWS Completo (10.000+ usuarios) |
| :--- | :--- | :--- | :--- |
| **Hosting Frontend + Backend + BD** | `$0` a `$7 USD/mes` (`$0` a `~$6.860 CLP/mes`) | **`$8.79 USD/mes`** (`~$8.600 CLP/mes` en KVM 2; renueva a `$14.99 USD` / `~$14.700 CLP`) | `$40` a `$55 USD/mes` (`~$39.200` a `~$53.900 CLP/mes`) |
| **Dominio `.cl` (NIC Chile)** | `~$10.950 CLP/año` (`~$915 CLP/mes`) | `~$10.950 CLP/año` (`~$915 CLP/mes`) | `~$10.950 CLP/año` (`~$915 CLP/mes`) |
| **Google Maps Platform (Places + Geocoding)** | **`$0 CLP/mes`** (cubierto por 10.000 eventos gratis/mes por SKU + `SessionToken`) | **`$0 CLP/mes`** hasta ~4.000–5.000 búsquedas/mes | `$15` a `$35 USD/mes` (`~$14.700` a `~$34.300 CLP/mes`) |
| **Pasarelas de Pago (Mercado Pago + Flow.cl)** | **`$0 fijo mensual`** (solo comisión por venta efectiva: `3,44%` a `3,80%` IVA incl.) | **`$0 fijo mensual`** | **`$0 fijo mensual`** |
| **Correos de Emergencia (Resend)** | **`$0 CLP/mes`** (hasta 3.000 correos/mes gratis) | **`$0 CLP/mes`** (o `$20 USD/mes` sobre 3.000 correos) | `$20 USD/mes` (`~$19.600 CLP/mes` por 50.000 correos) |
| **Google Play Store (Android)** | **`$25 USD` pago único de por vida** (`~$24.500 CLP` una sola vez) | Ya pagado (`$0/mes`) | Ya pagado (`$0/mes`) |
| **Apple App Store (iOS)** | **`$99 USD/año`** (`~$97.000 CLP/año` ≈ `$8.080 CLP/mes`) | `~$8.080 CLP/mes` prorrateado | `~$8.080 CLP/mes` prorrateado |
| **Compilación Móvil en la Nube (Expo EAS)** | **`$0 CLP/mes`** (15 builds Android + 15 builds iOS gratis al mes) | **`$0 CLP/mes`** | `$0` o `$19 USD/mes` si compilas +15 veces/mes |
| **TOTAL MENSUAL OPERATIVO (Web + Backend)** | **`~$1.000` a `~$7.800 CLP/mes`** | **`~$9.500 CLP/mes`** *(promocional 24m)* o **`~$15.600 CLP/mes`** *(precio normal)* | **`~$74.000` a `~$108.000 CLP/mes`** |

> [!TIP]
> **Punto de equilibrio comercial**: Con apenas **4 a 6 suscriptores del Plan Tutor Pro (`$2.990 CLP/mes`)** o **2 Placas Físicas Metálicas (`$7.990 CLP`)** vendidas al mes, cubres el **100% del servidor Hostinger KVM 2 + dominio `.cl` + Apple App Store prorrateado**.

---

## 2. Comparativa de Infraestructura: ¿Hostinger VPS vs. AWS vs. Stack Actual?

El repositorio incluye [`Dockerfile`](../Dockerfile), [`docker-compose.prod.yml`](../docker-compose.prod.yml) y [`.env.production.example`](../.env.production.example) para correr todo el monorepo unificado en un solo servidor cuando decidas migrar.

| Arquitectura | Plan Exacto y Recursos | Costo Mensual (USD / CLP) | Ventajas Clave | Desventajas / Cuidados |
| :--- | :--- | :--- | :--- | :--- |
| **Hostinger VPS (Todo el Monorepo en 1 lugar)** *(Recomendado relación precio/control)* | **KVM 1** (1 vCPU, 4 GB RAM, 50 GB NVMe, 4 TB tráfico)<br>**KVM 2** *(Ideal)* (2 vCPU, 8 GB RAM, 100 GB NVMe, 8 TB tráfico, datacenter Brasil/EE.UU.) | **KVM 1**: `$6.49 USD` (`~$6.360 CLP`) promo 24m / renueva `$11.99 USD` (`~$11.750 CLP`)<br>**KVM 2**: **`$8.79 USD` (`~$8.615 CLP`)** promo 24m / renueva **`$14.99 USD` (`~$14.690 CLP`)** | • **Cero cold-starts** (encendido 24/7).<br>• Frontend, Backend, WebSockets y PostgreSQL en la **misma máquina** (`<1 ms` entre API y BD).<br>• Factura fija predecible y datacenter en **São Paulo (Brasil)** con baja latencia a Chile (`~45-55 ms`). | • Requiere configurar proxy HTTPS (Caddy o Nginx) y respaldos periódicos de PostgreSQL. |
| **AWS Opción A: AWS Lightsail** *(Precio fijo en AWS)* | Instancia Linux **2 GB RAM / 2 vCPU** (`$12 USD`) o **4 GB RAM / 2 vCPU** (`$24 USD`) con IPv4 fija | **`$12` a `$24 USD/mes`** (`~$11.760` a `~$23.520 CLP/mes`) *(BD administrada Lightsail: `+$15 USD/mes`)* | • Infraestructura Amazon con tarifa plana mensual.<br>• Compatible con el mismo `docker-compose.prod.yml`. | • Entrega menos RAM y disco que Hostinger KVM 2 costando casi el doble. |
| **AWS Opción B: AWS Completo (EC2 + RDS + S3 + ALB)** | `EC2 t3.small` (`~$15`) + `RDS PostgreSQL db.t4g.micro` (`~$16`) + `IPv4` (`~$3.60`) + `S3/CloudFront/EBS` (`~$6-$15`) | **`$40` a `$55 USD/mes`** (`~$39.200` a `~$53.900 CLP/mes`) | • Alta disponibilidad empresarial, backups automáticos en RDS y elegible a créditos **AWS Activate**. | • Cobro variable por tráfico saliente (`$0.09 USD/GB`) y mayor complejidad de red. |
| **Stack Actual Optimizado (Sin apagar servidor)** | **Vercel** Hobby (`$0`) + **Render Starter** 24/7 (`$7 USD`) + **Supabase** Free (`$0` hasta 500 MB BD y 1 GB Storage) | **`$7 USD/mes`** (`~$6.860 CLP/mes`) *(Al pasar a Supabase Pro + Vercel Pro sube a `$52 USD/mes`)* | • Cero administración de Linux.<br>• Sin sueño en frío al usar Render Starter (`$7`). | • Sistema dividido en 3 proveedores y salto a `$25 USD/mes` en Supabase al superar 500 MB. |

### Levantar el Monorepo Unificado en Hostinger VPS o AWS Lightsail (con Caddy HTTPS automático)
```bash
cp .env.production.example .env.production
# Editar .env.production con DOMAIN, JWT_SECRET, POSTGRES_PASSWORD, llaves de pago, Google Maps y Resend
./scripts/deploy-hostinger.sh
```

---

## 3. Google Maps Platform (Mapa Visual + Places + Geocoding) + GPS Progresivo

- **Mapa Visual Principal (`GoogleUbicaMap.tsx` + `PROVIDER_GOOGLE` en móvil)**: Ya usa **Google Maps JavaScript API** en web (con modo claro/oscuro, botón Satélite y tarjeta flotante MUI) y **Google Maps nativo** en Android/iOS, con respaldo automático transparente a Leaflet si falta llave o falla autenticación.
  - **Dynamic Maps**: **10.000 cargas gratis/mes**, luego **`$7.00 USD` por cada 1.000 adicionales**.
- **GPS Progresivo (`watchPosition` sin caché)**: Implementado en [`client/src/services/geoService.ts`](../client/src/services/geoService.ts) y [`PetPublicProfilePage.tsx`](../client/src/pages/PetPublicProfilePage.tsx). Refina lecturas hasta `≤ 25 m` y evita falsas alarmas de escape perimetral. Costo: **`$0`**.
- **Google Places Autocomplete + `SessionToken` + Geocoding**: Se activa automáticamente con `VITE_GOOGLE_MAPS_API_KEY`. Cuenta con **10.000 eventos gratuitos al mes por cada SKU** (`Places Details Essentials` y `Geocoding`, luego **`$5.00 USD`** por cada 1.000 adicionales).
- **Seguridad de las llaves**: Restringir la llave Web por **HTTP Referrer** (`https://ubicadog.cl/*`), las llaves móviles por *Package Name + SHA-1* (Android) y *Bundle ID* `cl.ubicadog.app` (iOS), y fijar alerta de presupuesto de `$10 USD/mes` en Google Cloud Billing.

---

## 4. Pasarelas de Pago en Chile: Recaudación Líquida en CLP

| Producto / Plan en UbicaDog | Precio al Cliente | Líquido Abono Rápido (`3,80%` IVA incl.) | Líquido Estándar 3–10 días (`3,44%` IVA incl.) |
| :--- | :--- | :--- | :--- |
| **Afiche / Flyer Automático** | **`$990 CLP`** | **`$952 CLP`** | **`$956 CLP`** |
| **Pase Alerta Roja 72 Horas** | **`$1.990 CLP`** | **`$1.914 CLP`** | **`$1.922 CLP`** |
| **Plan Tutor Pro Mensual** | **`$2.990 CLP/mes`** | **`$2.876 CLP`** | **`$2.887 CLP`** |
| **Placa QR Oficial Digital** | **`$4.500 CLP`** | **`$4.329 CLP`** | **`$4.345 CLP`** |
| **Plan Manada / Hogar Múltiple** | **`$4.990 CLP/mes`** | **`$4.800 CLP`** | **`$4.818 CLP`** |
| **Placa Física Metálica + Envío** | **`$7.990 CLP`** | **`$7.687 CLP`** *(antes de placa y envío)* | **`$7.715 CLP`** *(antes de placa y envío)* |
| **Plan Tutor Pro Anual** | **`$24.990 CLP/año`** | **`$24.041 CLP`** | **`$24.131 CLP`** |

---

## 5. Publicación en Google Play Store (Android) y Apple App Store (iOS)

- **Google Play Console**: **`$25 USD` pago único de por vida** (`~$24.500 CLP`).
- **Apple Developer Program**: **`$99 USD/año`** (`~$97.000 CLP/año`).
- **Expo EAS Build & Submit**: **`$0 USD/mes`** en Plan Free (15 compilaciones Android + 15 compilaciones iOS en la nube al mes, sin requerir un Mac físico), configurado en [`mobile/eas.json`](../mobile/eas.json) y [`mobile/app.json`](../mobile/app.json).
- **Comisiones de tiendas**: Inscribirse en *Apple Small Business Program* y *Google Play 15% Tier* (15% en compras digitales in-app). Los bienes físicos (**Placa Metálica `$7.990 CLP`**) y las suscripciones compradas desde la web (`ubicadog.cl`) operan directo por Mercado Pago / Flow (`~3,5%`) sin comisión de tiendas.

---

## 6. Base de Seguridad Lista para Extender

Implementada en [`server/src/middleware/security.ts`](../server/src/middleware/security.ts) y auditable en `GET /api/admin/readiness`:
- Cabeceras HTTP (`nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`).
- *Rate-limiting* anti-fuerza bruta en autenticación y anti-spam en escaneos públicos QR (`429 RATE_LIMIT_EXCEEDED`).
- CORS estricto opcional (`CORS_STRICT=true`) + lista blanca de orígenes.
