# PRD · Qué vamos a construir (UbicaDog)

> Léelo antes de tocar el código. Lo que no esté aquí no se construye sin preguntar.

## En una frase
**UbicaDog** ayuda a **tutores de mascotas y vecinos en Chile** a **rescatar mascotas extraviadas en tiempo real y prevenir fugas con Placa QR + Radio Hogar Verde** sin **depender de carteles perdidos en redes sociales ni grupos dispersos de WhatsApp**.

## El problema
- **Qué pasa hoy**: Cuando una mascota se escapa, el tutor publica fotos en grupos aislados que nadie cerca del punto de fuga ve a tiempo, y quien encuentra al animal en la calle no tiene forma rápida de ubicar a la familia ni saber si escapó recién.
- **Qué le cuesta al usuario**: Horas críticas perdidas (en las primeras 6 horas la probabilidad de hallazgo cae drásticamente), angustia familiar y riesgo de atropello o extravío definitivo.

## Para quién
| Usuario | Qué quiere conseguir | Qué le frena hoy |
| :--- | :--- | :--- |
| **Tutor de mascota** | Registrar a su mascota, protegerla con Placa QR y activar alerta inmediata a vecinos si sale de casa. | Fricción al instalar apps pesadas, miedo a exponer su dirección exacta y lentitud al crear carteles. |
| **Vecino rescatista** | Reportar un perro/gato callejero en menos de 20 segundos o escanear su placa QR para avisar al tutor. | Formularios eternos que piden crear cuenta antes de ayudar o GPS impreciso. |
| **Super Administrador** | Moderar reportes, auditar seguridad/pagos y emitir alertas comunitarias oficiales. | Falta de trazabilidad o paneles sin control de acceso en servidor. |

## Qué hace (Versión 1 en Producción)

### 1. Mapa Radar en Vivo y Reporte Callejero Rápido
- **El usuario puede**: Ver mascotas perdidas y avistamientos callejeros en su zona (`1 km`, `3 km`, `5 km`, `10 km`) y publicar un avistamiento con foto comprimida y GPS progresivo (`≤ 25 m`).
- **Está bien hecha si**:
  - [x] El nuevo avistamiento aparece al instante vía `Socket.IO` sin recargar la página.
  - [x] Si falla el guardado, el modal **no se cierra ni borra los datos** ingresados.
- **Ojo con**: Señal 4G inestable, fotos verticales que no deben recortarse (`PetPhotoFrame`) y lecturas GPS en caché (`maximumAge: 0`).

### 2. Ficha de Mascota, Placa QR (`/p/:petId`) y Radio Hogar Verde (`150 m`)
- **El usuario puede**: Registrar su mascota (1 gratis; ilimitadas en planes pagados), descargar/comprar su Placa QR, activar el **Radio Hogar Verde (150 m)** y recibir alerta automática si alguien escanea el QR fuera de ese perímetro.
- **Está bien hecha si**:
  - [x] Un escaneo verificado a `> 150 m` pasa automáticamente la mascota a `isLost = true`, apaga el radio verde, dispara onda roja en vivo, Web Push y correo de emergencia a todos los tutores.
  - [x] Un escaneo dentro de casa con GPS de alta precisión no dispara falsas alarmas.

### 3. Planes y Micro-transacciones en CLP (`Mercado Pago Chile` + `Flow.cl`)
- **El usuario puede**: Elegir entre **Mercado Pago Chile** y **Flow.cl** para contratar `Plan Tutor Pro` (`$2.990/mes` o `$24.990/año`), `Plan Manada` (`$4.990/mes`, hasta 3 tutores), `Placa QR Digital` (`$4.500`), `Placa Física Metálica` (`$7.990`), `Alerta Roja 72h` (`$1.990`) o `Afiche Automático` (`$990`).
- **Está bien hecha si**:
  - [x] Los precios siempre se calculan en el servidor (`resolveOrderPricing`), nunca desde el cliente.
  - [x] Al volver del banco, el usuario regresa al mismo dominio conservando su sesión activa.

### 4. Instalación Directa Móvil (`Google Play`, `App Store` y `PWA`)
- **El usuario puede**: Tocar `"Instalar App en el Celular"` y ser llevado directo a **Google Play** (Android), **App Store** (iPhone/iPad) o al instalador visual de 1 toque según su dispositivo.

## Qué NO hace (todavía)
- **Directorio público de Veterinarias y Tiendas de Mascotas en menú/mapa**: Pausado en la interfaz para mantener 100% de foco en rescate (*Core Product First*).
- **Red social con chat abierto o comentarios públicos**: Se queda fuera para evitar spam, acoso o estafas a tutores desesperados.

## Límites y Plataforma
- **Moneda y mercado inicial**: Pesos Chilenos (`CLP`), Chile.
- **Plataformas**: Web PWA Mobile-First (`client/`), API + Socket.IO (`server/`) y App Móvil (`mobile/` con Expo EAS + empaquetado para Google Play / App Store).
