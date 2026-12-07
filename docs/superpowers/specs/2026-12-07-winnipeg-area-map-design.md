# Mapa de Winnipeg por áreas comunitarias (diseño aprobado)

Aprobado por Sebastian el 2026-12-07. Pedido: un mapa real de Winnipeg (no un círculo, no un mapa de calor), con las áreas nombradas, número de avisos y porcentaje.

## Decisiones
- Zonas = las 12 áreas comunitarias oficiales (límites del Gobierno de Manitoba, versión de salud WRHA 2020; incluye East y West St. Paul dentro de River East y Seven Oaks). Reemplaza la cruz NW/NE/SW/SE propuesta antes: los límites reales no necesitan ejes inventados.
- Solo avisos On site. La cola no cuenta.
- Colores pastel (5 tonos) solo para distinguir vecinos; todos los números están impresos. No es mapa de calor.
- "Surroundings" = Google dice que la localidad no es Winnipeg (Headingley, East/West St. Paul...) o el punto cae fuera de las 12 áreas.
- Geocodificador: Maps de Apps Script, máximo 1.000 llamadas por día, presupuesto de 100 s por corrida (trigger cada 10 min). Resultados en la pestaña opcional `GEO` (solo se agregan filas; una fila corregida a mano se respeta). Las direcciones no encontradas o vagas (APPROXIMATE) quedan como `none` y no se reintentan.
- El Sheet decide la zona de cada aviso y escribe los totales en DASHBOARD (`area`, `geo`); el portal solo los lee y dibuja (sin costo de CPU extra).
- Si falta la pestaña GEO, o falta el permiso de Maps, o se acaba la cuota: el dashboard sigue actualizándose.

## Fuera de alcance (por ahora)
Abrir la lista de avisos de un área (SIGNS no guarda el área), pueblos aledaños con datos propios, avisos en cola en el mapa.
