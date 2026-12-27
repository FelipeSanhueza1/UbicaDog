# Sistema de diseño · Cómo se ve (UbicaDog)

> Fuente maestra completa en [`client/DESIGN.md`](../client/DESIGN.md) e implementación en [`client/src/theme/muiTheme.ts`](../client/src/theme/muiTheme.ts). Cada pantalla nueva sale de aquí.

## Personalidad
- **En tres palabras**: Confiable, urgente, intuitiva.
- **Referencia visual**: Interfaz limpia tipo radar comunitario moderno con tarjetas claras y controles de emergencia al alcance del pulgar.
- **No se parece a**: Paneles corporativos saturados ni sitios con múltiples librerías CSS mezcladas.

## Colores
| Nombre | Hex | Para qué |
| :--- | :--- | :--- |
| **Principal (`primary`)** | `#2563EB` | Marca UbicaDog, botones principales, enlaces y estado confiable |
| **Secundario (`secondary`)** | `#F97316` | Acción crítica `"Reportar Callejero"` y alertas de avistamiento |
| **Terciario / Seguro (`tertiary` / `success`)** | `#10B981` | `"Radio Hogar Verde (150m)"`, mascota segura en casa o recuperada |
| **Error / Emergencia (`error`)** | `#DC2626` | Mascota perdida, Onda Roja activa, Alerta Roja 72h y acciones destructivas |
| **Aviso (`warning`)** | `#F59E0B` | Insignias de planes Pro/Manada y advertencias de señal GPS |
| **Fondo Claro / Oscuro** | `#F8FAFC` / `#0B0F19` | Fondo base de aplicación en modo *light* y *dark* |
| **Superficie Claro / Oscuro** | `#FFFFFF` / `#151D2F` | Tarjetas, modales y paneles flotantes |

## Letras
- **Titulares y texto**: `"Plus Jakarta Sans", "Roboto", sans-serif`.
- **Pesos**: `800` para títulos de impacto (`h1`–`h3`), `700` para encabezados de tarjetas/modales y botones (sin `UPPERCASE` forzado), `400`–`500` para lectura cómoda.
- **Inputs en móvil**: Tamaño mínimo efectivo `16px` para impedir auto-zoom brusco en iOS Safari.

## Piezas y Ergonomía Móvil
- **Librería única**: Material UI v6 (`@mui/material` + `@mui/icons-material`).
- **Área táctil mínima**: **`44 × 44 CSS px`** en todo botón, ícono interactivo, chip o item de menú.
- **Fotografías de mascotas**: Siempre mediante `PetPhotoFrame` (`object-fit: contain` con fondo ambiental difuminado) para no cortar cabezas ni patas.

## Estados (en todas las pantallas)
- **Cargando inicial**: Skeleton o `CircularProgress` centrado.
- **Refresco (Soft-loading)**: Conservar lista o mapa visible en pantalla sin desmontar componentes ni parpadear.
- **Error en formulario/modal**: Mantener el modal abierto con todos los campos intactos, mostrar `<Alert severity="error">` y habilitar reintento.
- **Mutación en curso**: Botón con `disabled={loading}` + spinner visible para impedir doble envío.

## Nunca
- Introducir Tailwind, Bootstrap o CSS externo que rompa el tema claro/oscuro de MUI v6.
- Usar `window.alert()` o `window.confirm()` nativos del navegador en flujos de usuario.
- Provocar desbordamiento horizontal (`overflow-x`) en pantallas móviles (`360px`–`430px`).
