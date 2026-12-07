# Dashboard admin v2 - diseño aprobado (2026-12-07)

Aprobado por Sebastian en el chat. Ronda 1 de 3: (1) esta, (2) modo soporte + carga CSV, (3) mapa de Winnipeg por zonas.

## Intención
Panel para el dueño, no para realtors: ver el estado de los avisos de un vistazo, atender lo urgente y entrar a las listas completas. Carga ligera (plan gratuito, 10 ms de CPU): el Worker lee solo pestañas ya calculadas por el Apps Script.

## Decisiones
- Fondo azul marino con resplandores (teal arriba izquierda, vino abajo). Tarjetas blancas translúcidas ("vidrio"): blanco ~94 %, desenfoque, borde interior y sombra suave. Se mantienen blancas por legibilidad. Menú lateral negro, iconos blancos.
- Ancho fluido. En pantallas >= 1500 px hay columna derecha (360 px) con "Needs attention". En pantallas menores esa tarjeta va justo debajo de las KPI.
- Tipografía: títulos y subtítulos en sentence case (solo la primera mayúscula). Título de página 28/700, título de tarjeta 16/700, subtítulo 13/400 gris, etiqueta 13/500 gris, cifras 700. Encabezados de tabla 12/600 sin mayúsculas forzadas.
- Fila de KPI (misma estructura y altura): Maintenance (primera y más ancha; muestra las 3 últimas solicitudes y pulsa si hay nuevas), Signs on site, In queue, Requests last 30 days, Portal access (53 de N realtors, barra fina, botón "Add users").
- Las KPI On site e In queue son enlaces (pestaña nueva) a /admin/signs. Cada una muestra "View all" visible.
- Se elimina la tarjeta "Where the list stands" y la lista larga "Oldest requests".
- "Needs attention": pestañas In queue > 30 days / Removals pending / On site > 1 year. 10 filas por pestaña y botón "View all (n)" a la lista filtrada.
- "Requests per week": columnas con el número encima; la semana en curso se dibuja más clara y marcada "in progress".
- "Requests by service": barras gruesas, sin pista gris, ordenadas, número y porcentaje al final de cada barra, color por servicio.
- Tablas de realtors y oficinas: solo los 10 primeros.
- Botones de acción: verbo + icono; primario negro, secundario con borde.

## Datos
- DASHBOARD (existente) agrega: attn_queue, attn_remove, attn_old (10 filas cada una). top_agent / top_office pasan a 10.
- SIGNS (pestaña nueva, OPCIONAL): solo queue + On site, ordenada por días. Si no existe, el script no falla y la lista de avisos muestra un aviso.
- Página /admin/signs: caché KV en texto (5 min), 50 por página, filtros (buscar, antigüedad, servicio), exportar CSV (neutraliza fórmulas).

## No incluido en esta ronda
Modo soporte, carga masiva CSV de usuarios, mapa por zonas (requiere geocodificar en Apps Script).
