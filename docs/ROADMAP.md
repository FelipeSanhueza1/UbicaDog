# Hoja de ruta · Qué va antes (UbicaDog)

> Si la IA te propone algo que no está en «Ahora», se apunta en «Ideas» y se sigue con lo de «Ahora».

## Ahora (Salida a Producción y Tiendas)
- [x] Optimización de latencia, compresión gzip y resiliencia *cold-start* (P1.1)
- [x] GPS progresivo satelital (`≤ 25 m`) y Google Maps Platform (mapa visual + Places + Geocoding)
- [x] Auditoría de 42 controles de seguridad, borrado de cuenta in-app y auditoría enmascarada
- [x] Páginas legales públicas (`/privacy` y `/terms`), modo offline PWA y script RLS de Supabase
- [x] Paquete completo de migración a Hostinger VPS (`Dockerfile`, `docker-compose.prod.yml`, `Caddyfile`, scripts backup/restore/deploy)
- [x] App móvil `mobile/` lista bajo `cl.ubicadog.app` con íconos reales, Google Maps nativo y pantallas core
- [ ] Cargar llaves reales en `.env.production` (Hostinger VPS, Google Maps, Mercado Pago/Flow, Resend)
- [ ] Apuntar DNS de `ubicadog.cl` a Hostinger VPS y ejecutar `scripts/deploy-hostinger.sh`
- [ ] Publicar fichas en **Google Play Console** y **Apple App Store Connect** y cargar `VITE_GOOGLE_PLAY_URL` / `VITE_APPLE_APP_STORE_URL`

## Después (Primer Mes con Usuarios Reales)
- Incorporar nuevas capturas o links de Reels de seguridad en `docs/RECURSOS_Y_AUDITORIA_SEGURIDAD.md`
- Ejecutar simulación autorizada de usuarios / pruebas de carga sobre staging (al confirmar la herramienta del Reel `DflC1XhPNhx`)
- Integrar *In-App Purchases* (`RevenueCat`) en `mobile/` si se venden planes digitales *dentro* de la app iOS/Android
- Activar alertas automáticas de backup fuera del servidor (S3 / Backblaze B2)

## Ideas (sin fecha)
- Reactivar directorios de Veterinarias 24h y Tiendas con cupones geolocalizados
- Escáner QR nativo dentro de la app móvil (`expo-camera`)
- Asistente WhatsApp Business para reportes rápidos de callejeros

## No se hará (por ahora)
- Chat abierto o comentarios públicos entre usuarios (riesgo de spam y estafas a tutores)
- Publicidad de terceros invasiva dentro del mapa de rescate
- Almacenar datos de tarjetas bancarias en servidores propios (delegado 100% a Mercado Pago / Flow)
