---
screen: procedencia
title: Procedencia
summary: Registro de solo lectura del origen de cada dato importado de la planilla y de si ya fue verificado.
video:
reviewed: 2026-12-17
related: [clientes, lotes, contratistas, insumos, acceso-local]
---

# Procedencia

## Para qué sirve

Muestra de dónde vino cada registro que se cargó por importación desde la planilla de los ingenieros (clientes, campos,
lotes, contratistas e insumos) y si alguien ya lo verificó. Sirve para auditar los datos importados y saber cuáles
conviene revisar antes de confiar en ellos.

## Conceptos

| Dato | Significado |
| --- | --- |
| Tipo de registro | Cliente, Campo, Lote, Contratista, Insumo u Orden de trabajo. |
| Referencia de origen | Hoja y fila de la planilla de donde salió el registro. |
| Estado | **Importado, sin verificar** o **Verificado**. |

Un registro de procedencia no reemplaza las validaciones del sistema: el dato importado pasó las mismas reglas que una
carga manual. Solo indica su origen.

## Cómo se hace

**Consultar el origen de un dato**

1. Entra en **Procedencia** (Auditoría). El listado ocupa todo el ancho, del registro más reciente al más antiguo; cada
   fila muestra el tipo de registro, la referencia de origen y el estado. **Vista** cambia entre **Lista** y **Tarjetas**.
2. Se cargan de a 100. Debajo del listado, "Mostrando N de T" dice cuántos ves del total; **Cargar más** trae los 100
   siguientes y los agrega al final.
3. Para encontrar uno, escribe en **Buscar** parte de la hoja, la fila o un texto de la fila importada (por ejemplo el
   nombre de un lote). La búsqueda se aplica al dejar de escribir y vuelve a empezar desde los más recientes.
4. **Tipo de registro** muestra solo los de un tipo (por ejemplo, Lote). **Todos** quita el filtro.

**Importar datos de la planilla (sysadmin)**

1. Con el sistema local en marcha, ejecuta `tools/import-workbook.ps1 -Workbook <ruta> -DryRun` para ver los conteos
   sin cambiar nada.
2. Ejecuta el mismo comando sin `-DryRun` para importar. Los nombres que ya existen se saltean; cada registro creado
   queda como "Importado, sin verificar".
3. Repetir la importación no duplica datos.

## Reglas y validaciones

- La pantalla es de solo lectura: no se crean ni se editan registros desde aquí.
- Si la carga falla, el aviso de error reemplaza al "Cargando…"; **Actualizar** vuelve a intentarlo.
- Un registro con procedencia (un cliente, campo, lote, contratista o insumo importado) no se puede eliminar: el aviso
  dice "No se puede eliminar porque está en uso. Puedes darlo de baja."
- La importación nunca carga macros de la planilla y solo muestra conteos y números de fila, no valores.
- Los datos reales se guardan solo en la base de datos privada local.

## Preguntas abiertas

- Q1: dos firmas de la planilla que no coinciden con ningún cliente ([preguntas](../engineer-questions.md)).

## Notas técnicas

- Ruta: `GET /import-records?limit=&offset=&q=&entityType=&entityId=` (round-polish S12): `limit` de 1 a 500 (100 por
  defecto), `offset` no negativo, el más reciente primero; el total filtrado en la cabecera `X-Total-Count`. Una página
  inválida responde 400 "Invalid page". El Cuaderno de campo pide solo los del lote abierto
  (`entityType=plot&entityId=<id>`).
- Tabla: `import_records` (único por tipo y entidad, con `raw_payload` jsonb y `verified`). Migraciones
  `005_import_records.sql` y `006_catalogs.sql` (contratistas e insumos).
- Importador: `tools/import-workbook.ps1` y `tools/AgroOperations.WorkbookImport`. Lee la hoja de catálogos
  (contratistas, insumos), `BASEDATOS` (clientes, campos y lotes con código y superficie) y `Registros` (próximo número
  de OT de cada firma).
- Pantalla: `web/app/backoffice/provenance.jsx` (consulta en `lifecycle.mjs` `provenanceQuery`, páginas con el reductor de
  la lista de OT de `work-orders.mjs`); dominio `ImportProvenanceService.cs`.
