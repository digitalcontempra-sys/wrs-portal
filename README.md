# WRS Portal — Where Realtors Shop (Estate Signs HD)

Portal para que los realtors vean sus letreros activos y el historial de pedidos, y envíen nuevas solicitudes de servicio.
Es un único Cloudflare Worker que usa un Google Sheet (pedidos) y una base D1 (usuarios, auditoría, mantenimiento).

- **URL:** https://wrs-portal.digitalcontempra.workers.dev/
- **Worker:** `wrs-portal` (cuenta de Cloudflare de digitalcontempra)
- **Este repo se creó el 2026-12-03** a partir de la versión desplegada `3489c869` (archivo `worker_v8.js`) más las correcciones de seguridad descritas abajo. Hasta ese día el código solo existía dentro de Cloudflare.

## Estructura del código

```
src/
  index.js          router principal (fetch): login, sesión, páginas del realtor, /geo, /submit, /profile
  config.js         constantes (ID del Sheet, tiempos, servicios, colores)
  shared/           status.js (reglas de estado) · sheets.js · cache.js (caché de texto)
                    security.js (escape, headers, tokens) · auth.js (claves, sesiones, D1) · util.js
  ui/               css.js · icons.js · layout.js (barra, login, cambio de clave) · orders.js (tarjetas y mapa)
  geo/geocode.js    búsqueda de direcciones en OpenStreetMap
  admin/            routes.js (/admin, /maintenance) · views.js · css.js
  assets/           logo.js y leaflet.js (texto largo, no editar a mano)
test/run.mjs        pruebas (npm test)
db/schema.sql       tablas de D1        tools/   herramienta de migración de usuarios
worker.js           GENERADO por `npm run build`; es lo que se pega en Cloudflare
```

**Flujo de trabajo:** editar `src/` → `npm run lint` → `npm run build` → `npm test` → pegar `worker.js` en Cloudflare (Edit code → Deploy).
`worker.js` se guarda en el repo para que siempre haya una copia lista para desplegar; no se edita a mano.

## Apps Script del dashboard (`apps-script/`)

Un script dentro del Google Sheet (no del Worker) lee `Infinity List` cada 10 minutos y escribe **solo** tres pestañas nuevas:
`ACTIVE` (cola + On Site + últimos 90 días), `DASHBOARD` (números ya calculados, ~90 filas) y `SNAPSHOTS` (una fila por día, para tendencias).
`apps-script/Code.gs` es **generado** (`npm run build:script`) y copia las reglas de estado de `src/shared/status.js`, así el Sheet y el portal nunca discrepan.
Pruebas: `test/apps-script.mjs` (con una hoja de ejemplo; los datos reales nunca se guardan en el repo).

## Cómo funciona

```
Navegador ──► Cloudflare Worker (worker.js) ──► Google Sheets API v4
                     │
                     └──► KV WRS_CACHE (caché de 5 min + contador de intentos de login)
```

- El código vive en módulos dentro de `src/` y se empaqueta en un solo archivo (`worker.js`, generado) que se pega en Cloudflare. Backend y frontend: genera el HTML en el servidor y un poco de JavaScript en el navegador para filtrar tarjetas.
- La hoja de cálculo es la fuente de verdad. El portal es una vista encima de ella y escribe solo nuevas solicitudes y cambios de perfil.
- El caché en KV (5 min) existe porque la hoja tiene más de 24.000 filas y procesarla en cada visita excede el límite de CPU del plan gratuito (error 1102).

## Pestañas del Google Sheet

**`Infinity List`** — los pedidos. El código lee las columnas por el nombre del encabezado (en minúsculas): `date`, `driver date`, `address`, `service`, `agent`, `office`, `additional`.
Al enviar una solicitud, el portal agrega una fila A:M en este orden:

| Posición | Contenido |
|---|---|
| A | fecha de hoy |
| B, C, D | vacías (C es la columna `driver date`, la que llena el equipo al completar) |
| E | dirección |
| F | servicio |
| G | agente (nombre de usuario) |
| H | oficina |
| I | instrucciones especiales |
| J, K, L | vacías |
| M | `Portal` (origen de la solicitud) |

**`USERS`** — los accesos: `username`, `password`, `agent_match`, `office` (columnas A:D, en ese orden). `agent_match` es el texto con el que se filtran los pedidos del realtor.

## Reglas de estado

El estado no es una columna: se calcula con la columna `driver date` (col. C), donde el equipo escribe algo como `JUN 16-RP`.

| Condición | Estado | Pestaña |
|---|---|---|
| `driver date` sin ningún dígito | In Queue | Active |
| Con fecha, servicio For Sale o For Rent, y no existe un `Remove` para la misma dirección y agente | On Site | Active |
| Con fecha, For Sale/For Rent, y existe un `Remove` para la misma dirección y agente | Completed | History |
| Con fecha, cualquier otro servicio | Completed | History |

- La fecha de completado se arma en el servidor: mes y día de `driver date` más el año de la columna `date`.
- La columna "Billed" ya no se usa y no existe badge "Pending" (confundía a los realtors).
- El historial muestra primero lo más reciente.

## Rutas

| Ruta | Qué hace |
|---|---|
| `GET /` | Pedidos activos |
| `GET /history` | Historial |
| `GET/POST /request`, `/submit` | Formulario y envío de nueva solicitud |
| `GET/POST /profile` | Cambiar oficina y contraseña |
| `POST /login`, `GET /logout` | Entrar y salir |

## Configuración requerida

| Nombre | Tipo | Para qué |
|---|---|---|
| `GOOGLE_PRIVATE_KEY` | Secret | Llave privada de la service account `wrs-portal-reader@…`, en base64 (el cuerpo del PEM, sin las líneas `-----BEGIN/END-----`). Va como Secret, no como variable normal: copiada como variable se corrompe. |
| `SESSION_SECRET` | Secret | **Nuevo.** Texto aleatorio de 16+ caracteres que firma las cookies de sesión. Sin él el portal responde error 500 a propósito. |
| `WRS_CACHE` | KV namespace | Caché del Sheet y contador de intentos fallidos de login. |

El ID de la hoja (`SHEET_ID`) y el correo de la service account están escritos al inicio de `worker.js`. No son secretos.
La service account debe tener acceso de **editor** a la hoja (el portal escribe solicitudes y cambios de perfil).

## Cómo desplegar

**Primera vez con estas correcciones (orden importante):**

1. En Cloudflare → Workers & Pages → `wrs-portal` → Settings → Variables and Secrets, crear el Secret **`SESSION_SECRET`** con un valor aleatorio largo (por ejemplo, el que genere tu gestor de contraseñas, 32 caracteres o más).
2. Entrar a **Edit code**, reemplazar todo el contenido de `worker.js` por el de este repo y pulsar **Deploy**.
3. Todos los realtors tendrán que volver a iniciar sesión una vez (las cookies viejas dejan de valer, es lo esperado).

**Con Wrangler (opcional):** poner el ID real del KV en `wrangler.jsonc`, luego `npx wrangler secret put SESSION_SECRET` y `npx wrangler deploy`.

**Para volver atrás:** pestaña Deployments → versión `3489c869` → menú ⋯ → rollback. (Esa versión es la anterior, sin las correcciones de seguridad.)

## Seguridad: qué se corrigió

Antes, la cookie de sesión era JSON en base64 sin firma: cualquiera podía fabricar una con `agent_match` vacío y ver **todos** los pedidos de todos los agentes. Cambios:

- Cookie de sesión **firmada con HMAC-SHA256** (`SESSION_SECRET`), con vencimiento de 24 h y flags `HttpOnly; Secure; SameSite=Lax`. Solo guarda el usuario; oficina y `agent_match` se leen siempre del Sheet.
- Un usuario con `agent_match` vacío ve **cero** pedidos (antes veía todos).
- Eliminada la ruta `/debug`.
- Todo texto que viene del Sheet o de formularios se escapa antes de mostrarse (HTML y datos incrustados en `<script>`), contra XSS.
- Lo que se escribe al Sheet se protege contra inyección de fórmulas (un valor que empieza con `=`, `+`, `-` o `@` se guarda como texto).
- La solicitud de servicio valida el tipo de servicio y limita la longitud (dirección 200, instrucciones 1000, oficina 100).
- Comparación de contraseñas en tiempo constante; no se acepta contraseña vacía.
- Máximo 10 intentos fallidos de login por IP cada 15 minutos.
- Cabeceras de seguridad (CSP, `X-Frame-Options`, `no-store`, etc.).
- Los errores internos ya no se muestran al usuario; quedan en los registros de Cloudflare (Observability → Logs).

## Pendiente / limitaciones conocidas

- **Contraseñas en texto plano** en la pestaña `USERS` (y copiadas al caché KV). Lo correcto es guardar un hash; requiere migrar las contraseñas actuales.
- **`agent_match` coincide por subcadena** (`includes`): un agente con `agent_match` "Jo" vería también los pedidos de "John". Antes de cambiarlo a coincidencia exacta hay que revisar los valores reales de `USERS` y de la columna `agent` del Sheet.
- Mínimo de contraseña: 4 caracteres.
- La service account tiene permiso de escritura sobre todo el documento, no solo sobre las pestañas que usa el portal.
- No hay pruebas automáticas en el repo (las pruebas de seguridad de esta revisión se corrieron aparte con un simulador de Sheets y KV).
