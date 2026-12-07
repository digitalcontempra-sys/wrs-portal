# Guía para agentes (Claude Code y similares)

- Edita solo `src/`. `worker.js` es generado: corre `npm run build` y haz commit de ambos.
- Antes de cada PR: `npm run lint && npm run build && npm test` (las pruebas corren contra `worker.js`).
- No agregues dependencias de ejecución: el Worker corre sin `node_modules`. `esbuild`/`eslint` son solo de desarrollo.
- El Sheet es la fuente de verdad de los pedidos; D1 guarda usuarios, auditoría y mantenimiento. Nunca escribas claves reales en el repo.
- Límite de CPU del plan gratuito: 10 ms por visita. No leas ni proceses el Sheet completo por visita (ver `shared/cache.js`).
- Reglas de estado (Cancel/Hold, Remove por palabra clave): `src/shared/status.js`. Cámbialas solo con la prueba correspondiente.
- Las pruebas de D1 usan `node:sqlite` en lugar de D1; `db/schema.sql` debe quedar sin comentarios ni transacciones (la consola de D1 los rechaza).
