# PROYECTO — WRS Portal (Where Realtors Shop · Estate Signs HD)

Resumen del proyecto, estado actual y hoja de ruta. Última actualización: 2026-12-03.

## 1. Qué es y para qué sirve

Portal web para que los realtors clientes de Estate Signs HD vean:
- sus letreros **activos** (En cola / En sitio),
- el **historial** de pedidos completados,
- y envíen **nuevas solicitudes** de servicio (For Sale, Remove, Fix, etc.).

Principio de diseño: **el Google Sheet "Infinity List" sigue siendo la fuente de verdad** de las órdenes. El portal es una vista encima de él; no reemplaza el flujo operativo del equipo (llamadas, formulario web y parser de correo que alimentan el Sheet).

### Principios que no se tocan
1. **Función central:** cada realtor ve cuántos avisos tiene, sus órdenes activas (En cola / En sitio), su historial, y puede pedir nuevos servicios. Todo cambio se mide contra esto.
2. **El Sheet es la fuente de verdad** de las órdenes. El portal solo las lee y agrega filas de solicitud; nunca borra ni reescribe órdenes.
3. **Las reglas de estado no cambian** (sección 5) salvo decisión expresa.
4. **Nada se rompe en producción:** cada cambio va en una rama, con pruebas, y se despliega solo después de revisarlo. La versión anterior siempre queda disponible para rollback.
5. **Migración sin saltos:** la pestaña `USERS` se mantiene como respaldo hasta que la base nueva esté probada con datos reales.
6. **Las contraseñas nunca se comparten por chat.** Las claves actuales se convierten en hash con un script que corre en el computador de Sebastian.

## 2. Dónde vive cada cosa

| Pieza | Ubicación |
|---|---|
| Portal en producción | https://wrs-portal.digitalcontempra.workers.dev/ |
| Worker de Cloudflare | `wrs-portal` (cuenta digitalcontempra) — versión activa `67282912` |
| Código | GitHub: `digitalcontempra-sys/wrs-portal` (rama `main` = lo desplegado) |
| Base de datos de órdenes | Google Sheet "Infinity List" (ID `1qfNl8FndjffA1mx7Sx0ZlvDgTkcJh74viTnuhgLZRMw`) |
| Usuarios y contraseñas | Pestaña `USERS` del mismo Sheet |
| Caché | Cloudflare KV `WRS_CACHE` (5 min) |
| Secretos | Cloudflare: `GOOGLE_PRIVATE_KEY`, `SESSION_SECRET` |

**No confundir con** `contempra_portal` / `contempra-dashboard`: es otro proyecto (dashboard interno de órdenes de trabajo de Contempra Signs), con otro Worker, otro KV (`CONTEMPRA_CACHE`) y otra hoja. Solo comparten la service account de Google.

## 3. Archivos de esta carpeta

| Archivo | Qué es |
|---|---|
| `worker.js` | Código actual (versión corregida y desplegada, 510 líneas) |
| `worker_v8_original.js` | Respaldo del código anterior (`3489c869`, sin correcciones de seguridad) |
| `wrangler.jsonc` | Configuración de Wrangler (falta poner el ID real del KV si se despliega con `wrangler`) |
| `README.md` | Documentación técnica: hojas, columnas, reglas de estado, rutas, despliegue |
| `.gitignore` | Evita subir secretos y archivos locales |
| `PROYECTO.md` | Este documento |

## 4. Historia resumida

1. **Origen:** el portal se armó en conversaciones anteriores con Claude y se pegó a mano en el editor de Cloudflare (todos los despliegues figuran como "Manually deployed"). Nunca hubo repo ni archivos en el computador: el código solo existía dentro de Cloudflare.
2. **2026-12-03 — Revisión y respaldo:** se sacó el código de Cloudflare, se subió a GitHub (`main` = original) y se creó el README.
3. **2026-12-03 — Seguridad (PR #1, ya unido y desplegado):** ver sección 6.

## 5. Reglas de negocio (no cambiar sin pensarlo)

- El **estado** no es una columna: se calcula con la columna `driver date` (col. C), donde el equipo escribe algo como `JUN 16-RP`.
  - Sin dígitos → **In Queue**.
  - Con fecha + servicio For Sale / For Rent + sin `Remove` posterior para la misma dirección y agente → **On Site**.
  - Con fecha en cualquier otro caso → **Completed** (Historial).
- La fecha de completado se arma en el servidor (mes y día de `driver date` + año de la columna `date`). Hacerlo en el navegador falló por problemas de escape.
- La columna "Billed" ya no se usa.
- No hay badge "Pending": confundía a los realtors (parecía que nadie había trabajado la orden cuando solo faltaba facturar).
- El caché KV es obligatorio: la hoja tiene más de 24.000 filas y sin caché se excede el límite de CPU del plan gratuito (error 1102).
- La llave privada de Google va como **Secret**, nunca como variable normal (se corrompe el base64).

## 6. Seguridad: lo que se corrigió el 2026-12-03

- Cookie de sesión firmada (HMAC-SHA256, `SESSION_SECRET`), 24 h, `HttpOnly; Secure; SameSite=Lax`. Antes era JSON en base64 sin firma: se podía fabricar una cookie con `agent_match` vacío y ver las órdenes de todos los agentes.
- Un usuario con `agent_match` vacío ve cero órdenes (antes veía todas).
- Eliminada la ruta `/debug`.
- Escape de HTML y de datos embebidos (XSS); protección contra fórmulas al escribir en el Sheet.
- Validación de servicio y longitudes; comparación de contraseñas en tiempo constante; máximo 10 logins fallidos por IP cada 15 min; cabeceras de seguridad; errores internos solo en los logs.

## 7. Deuda técnica conocida

1. **Contraseñas en texto plano** en la pestaña `USERS` (y copiadas al caché KV). Es lo más importante que queda.
2. **`agent_match` coincide por subcadena** (`includes`): un agente "Jo" vería también los pedidos de "John".
3. Mínimo de contraseña: 4 caracteres; sin recuperación de contraseña.
4. La service account tiene permiso de edición sobre todo el documento.
5. Sin pruebas automáticas en el repo.
6. Todo el código está en un solo archivo (`worker.js`, con el logo en base64 dentro).
7. Los usuarios se gestionan editando el Sheet a mano.

## 8. Hoja de ruta: evolucionar estructura y base de datos de usuarios

**Objetivo:** sacar usuarios y accesos de una pestaña del Sheet y llevarlos a una base de datos propia, sin tocar el flujo de órdenes.

### Opción recomendada: Cloudflare D1 (SQL) para usuarios; el Sheet sigue con las órdenes
- Ya estás en Cloudflare; D1 tiene plan gratuito y se conecta al Worker con un *binding* (sin servidores nuevos).
- Contraseñas con **hash** (PBKDF2 con sal, vía WebCrypto, disponible en Workers).
- Permite roles, varios nombres por agente, sesiones revocables y registro de actividad.

Modelo de datos propuesto (borrador):

| Tabla | Campos principales |
|---|---|
| `users` | id, email/usuario, nombre, `password_hash`, `password_salt`, rol (`realtor`/`admin`), oficina, activo, creado, último acceso |
| `agent_aliases` | id, user_id, `agent_name` exacto como aparece en la columna `agent` del Sheet (resuelve la coincidencia por subcadena) |
| `sessions` (opcional) | id, user_id, expira, revocada — permite "cerrar todas las sesiones" |
| `audit_log` | id, user_id, acción (login, solicitud, cambio de perfil), fecha, IP |

### Fases propuestas
1. **Diseño y decisiones** (esta sección): confirmar el modelo, los roles y las funciones del editor; levantar los casos de alias. *(En curso.)*
2. **Estructura del código:** dividir `worker.js` en módulos (auth, sheets, vistas, rutas) con pruebas automáticas. Esto reduce el riesgo de las fases siguientes.
3. **Crear D1 y migrar:** importar `USERS` con las contraseñas ya convertidas en hash (el realtor sigue entrando con la misma clave).
4. **Cambiar el login** para leer de D1 y mapear agentes por `agent_aliases` (coincidencia exacta). Mantener `USERS` como respaldo durante un tiempo.
5. **Funciones nuevas:** panel de administración para crear y desactivar usuarios, restablecimiento de contraseña por un administrador, mejores reglas de contraseña.
6. **Retirar** la pestaña `USERS` y las contraseñas del Sheet y del caché.

### Alternativas descartadas por ahora
- **Cloudflare Access / un proveedor de identidad externo** (Google login, Auth0): mejor seguridad, pero los realtors tendrían que tener cuenta con ese proveedor.
- **Supabase / Firebase:** más funciones, pero agregan un servicio nuevo fuera de Cloudflare.

### Decisiones tomadas (2026-12-03)
1. **Escala:** hoy 54 usuarios; meta de 100 o más. Son pocos y casi fijos, así que no hace falta diseñar para miles: D1 gratuito sobra y la migración se puede hacer de una vez.
2. **Identificación:** se mantiene el **nombre** para entrar. En el **primer inicio de sesión** se pedirá un **correo electrónico** como dato de contacto. El portal **no envía correos** (ver "Administración y recuperación de acceso").
3. **Rol de administrador:** sí. Las funciones del editor están por definir (ver propuesta abajo).
4. **Varios nombres por agente:** ocurre a veces. Decisión final en la sección "Decisiones de diseño confirmadas (2026-12-04)".

### Decisiones de diseño confirmadas (2026-12-04)
1. **La coincidencia ayuda, no restringe.** Se mantiene la coincidencia por nombre completo (sin distinguir mayúsculas ni espacios dobles), de modo que "Ed Dale Team", "Paul Evans 204-…" o "Roz Matos / Royce Finley" siguen apareciendo al usuario correspondiente. Se suma una tabla de **alias** para los casos que la coincidencia no resuelve (errores de escritura, nombres distintos). La coincidencia se hará sobre el nombre completo y limpio, no sobre fragmentos, para que un nombre corto nunca capture el de otra persona.
2. **Una orden puede verla más de un usuario.** Si una orden menciona a dos usuarios, cada uno la ve en su perfil. Hoy ningún nombre de agente cae en dos usuarios, así que no cambia nada visible.
3. **Alcance inicial:** los 53 usuarios actuales (los que más órdenes generan). Los demás se agregarán después desde el panel de administrador.
4. **Claves actuales se mantienen** (convertidas en hash), y **todos deben cambiarla en el primer inicio de sesión**, junto con registrar su correo. El mínimo de contraseña sube de 4 a 8 caracteres.
5. **Quinta columna de `USERS` (sin encabezado):** marca qué realtors **ya usan el portal** (3 de 53 hoy). Es informativa, no controla el acceso. Pasa a ser un campo `portal_activo` en la tabla de usuarios, para seguir el despliegue gradual.

### Datos del Sheet que respaldan el diseño (revisión del 2026-12-04)
- `Infinity List`: 31.767 órdenes y unos 3.000 nombres de agente distintos; 53 son usuarios del portal.
- Con coincidencia exacta, 36 usuarios perderían 586 órdenes (cerca del 7 % de las que ven). Por eso se conserva la coincidencia flexible.
- Esas 586 órdenes: 79 con teléfono pegado al nombre, 230 con sufijo Team/Group/Sign, 253 con co-agente o asistente (por ejemplo "A / B", "A (B)") y 24 con variantes o errores de escritura.
- Casos con peso real: Jean Ancel (36 órdenes exactas y 129 junto a Stephen Patrick), Royce Finley (98 con otros agentes) y Tony Panchhi (17 con Jessie o Jesse). Los co-agentes no tienen usuario propio.
- Unos 2.800 nombres de agente no tienen usuario (23.407 órdenes): posibles usuarios futuros.
- El panel de administrador debe listar los nombres que no pertenecen a ningún usuario ni alias, para detectar casos nuevos.

### Propuesta: funciones del editor (administrador)
Para decidir cuáles entran en la primera versión:
- Ver la lista de usuarios con búsqueda (nombre, oficina, correo, último acceso, estado).
- Crear un usuario: nombre, oficina, nombres de agente asociados, contraseña temporal que debe cambiar al entrar.
- Editar nombre, oficina y alias de agente.
- Desactivar o reactivar un usuario (sin borrarlo, para no perder el historial).
- Restablecer contraseña (genera una temporal; el usuario la cambia al entrar).
- Cerrar todas las sesiones de un usuario.
- Marcar quién todavía no ha dado su correo.
- Ver el registro de actividad (entradas, solicitudes, cambios de perfil).
- Detectar nombres en la columna `agent` del Sheet que no pertenecen a ningún usuario ni alias (para ver pedidos "huérfanos").
- Más adelante: importar usuarios desde CSV, asignar roles adicionales (por ejemplo, solo lectura para tu equipo).

### Administración y recuperación de acceso (decidido 2026-12-04)
- **Un solo administrador por ahora: Sebastian** (decidido 2026-12-04). Jeff Baumer y "MB" no se agregan por ahora. Entra con el mismo login de nombre y contraseña; la diferencia es el rol `admin` en la tabla de usuarios. Mínimo de contraseña para administradores: 12 caracteres.
- **Sin correos automáticos:** el portal no envía correos, para no depender de servicios de pago ni de terceros. El correo que se pide en el primer inicio de sesión queda solo como dato de contacto y para verificar la identidad cuando alguien pide ayuda.
- **Recuperación de acceso:** el realtor se lo pide a un administrador, que genera una clave temporal desde el panel; el realtor la cambia al entrar. Como hay un solo administrador, si él olvida su clave el camino es el restablecimiento de emergencia (más adelante se puede sumar un segundo administrador). Último recurso: restablecimiento de emergencia desde la cuenta de Cloudflare (comando sobre la base D1).
- Nota: Cloudflare Email Routing solo *recibe* correos, y el envío gratuito de MailChannels para Workers terminó en 2024. Enviar correos desde el portal implicaría un servicio externo, por eso se descarta.

### Fase de diseño visual y pestaña "On Site" (requisitos de Sebastian, 2026-12-04)
Solo cambia la presentación; las reglas de estado y los datos no se tocan. Referencia visual: el dashboard de Contempra (`contempra-dashboard`).
- Estilo moderno y elegante, tipo Apple, coherente con el dashboard de Contempra: logo, reloj, tarjetas de resumen, filtros tipo pastilla.
- Mejor organización: en lugar de listas, **tarjetas de orden** más útiles, y un tablero con la información agrupada (resumen arriba, filtros, tarjetas).
- **Iconos** (SVG integrados, sin dependencias externas) en lugar de emojis.
- **Reloj con hora y fecha en zona horaria de Manitoba** (America/Winnipeg), calculado en el navegador.
- Pestañas: **Active · On Site · History** + Service Request. La pestaña nueva **On Site** muestra un **mapa con un punto por cada aviso instalado**.
- Mapa: la opción gratuita es OpenStreetMap con Leaflet (sin clave ni cuenta de facturación). Google Maps requiere clave de API y una cuenta de facturación con tarjeta, aunque su uso a este volumen probablemente quede dentro del crédito mensual gratuito. Decisión pendiente.
- Las direcciones del Sheet son incompletas (por ejemplo, "99 quayside", sin ciudad). Hay que convertirlas en coordenadas (geocodificar), asumiendo Winnipeg, MB por defecto, guardar el resultado en caché y marcar las que no se puedan ubicar.
- La política de seguridad de contenido (CSP) del portal deberá ampliarse para permitir el mapa.
- Se hace en una rama propia, con revisión visual antes de desplegar.

### Estado de la fase de diseño (2026-12-04)
- **Hecha y fusionada a main (PR #6); falta desplegar** (Sebastian pega `worker.js` en Edit code y pulsa Deploy). Aprobada por Sebastian tras revisar capturas.
- Mapa: **OpenStreetMap + Leaflet 1.9.4**, servido por el propio Worker (`/assets/leaflet.js` y `.css`). Las direcciones se buscan en Nominatim desde el servidor (`/geo`), máx. 1 por segundo, y el resultado se guarda en KV (`geo:<dirección>`; las no encontradas se reintentan a los 7 días).
- Límites a vigilar: el plan gratuito de KV permite ~1.000 escrituras por día (cada dirección nueva usa una); las políticas de uso de OSM/Nominatim piden atribución (ya incluida) y uso moderado.
- Direcciones incompletas pueden no ubicarse; en la lista aparecen como "Not on map".
- `today()` ahora usa hora de Manitoba. El reloj se actualiza en el navegador cada segundo.
- `worker.js` pesa ~265 KB por llevar Leaflet incluido.

### Decisiones del 2026-12-04 (14:19)
- Administrador: solo Sebastian por ahora. Mapa: OpenStreetMap (decidido).
- **Importar realtors por CSV** entra en el editor (fase 2).
- Orden de fases aprobado: primero diseño y mapa (hecho), después usuarios y base de datos D1 (cambio de más riesgo).

### Preguntas abiertas
- Mejoras de diseño adicionales que Sebastian quiera agregar tras ver el portal en producción.

## 9. Cómo desplegar (resumen; el detalle está en README.md)

1. Cloudflare → `wrs-portal` → Edit code → pegar `worker.js` → Deploy.
2. Si falla: Deployments → versión `3489c869` → ⋯ → rollback.
3. Los secretos `GOOGLE_PRIVATE_KEY` y `SESSION_SECRET` ya están creados en Cloudflare. No guardarlos en GitHub ni compartirlos en chats.
4. Si un secreto llega a escribirse en un chat o archivo, se considera comprometido: crear uno nuevo y reemplazarlo.

## 10. Para retomar el trabajo con Claude

- El proyecto en Claude se llama **"Consultas Real Estate"**.
- Repo: `digitalcontempra-sys/wrs-portal`. La app de Claude para GitHub ya está instalada en esa cuenta.
- **Flujo acordado (2026-12-03):** Claude hace todo el trabajo de Git: crea la rama, hace el commit, la sube, abre el Pull Request y lo une a `main` (sin que Sebastian tenga que hacerlo en GitHub). Cada cambio sigue yendo en una rama con su PR para que quede el historial y se pueda revertir.
- **Lo único que sigue siendo manual** es el despliegue en Cloudflare (pegar `worker.js` en Edit code y pulsar Deploy), porque Claude no tiene acceso a la cuenta de Cloudflare.
- **Pendiente (opcional):** despliegue automático. Cloudflare puede conectarse al repo (Workers & Pages → `wrs-portal` → Settings → Build → Connect to Git) y desplegar solo cada vez que `main` cambie. Antes hay que poner el ID real del KV en `wrangler.jsonc` y decidir si se quiere que todo lo que llegue a `main` se despliegue de inmediato.
- Para modificar el portal, decirle a Claude: "trabajemos en wrs-portal, rama nueva desde main".
- Nunca pegar contraseñas, claves ni la columna de contraseñas de `USERS` en el chat.
