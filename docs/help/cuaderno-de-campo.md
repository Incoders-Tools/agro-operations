---
screen: cuaderno-de-campo
title: Cuaderno de campo
summary: El estado actual y el historial de cada lote (órdenes, cultivos, análisis de suelo y rotaciones importadas), pensado para consultarlo desde el celular en el campo.
video:
reviewed: 2026-12-16
related: [buscar-lote, lotes, ordenes-de-trabajo, impresion-ot, analisis-de-suelo, procedencia]
---

# Cuaderno de campo

## Para qué sirve

Es la ficha de cada lote para decidir en el campo: qué cultivo tiene, qué se hizo, qué está pendiente y qué dijo el
último análisis de suelo, en una sola pantalla. La puede abrir cualquier usuario que haya ingresado. Solo consulta: no
crea ni modifica datos.

Abre directamente en la dirección **/cuaderno** (guárdala en la pantalla de inicio del celular) y también desde el menú,
debajo de **Buscar lote**. Si entras por /cuaderno, después de ingresar se abre esta pantalla.

El cuaderno ocupa su propia página, sin el menú del backoffice. La barra oscura de arriba dice **CUADERNO DE CAMPO** y, a
la derecha, tiene **Volver al sistema** (vuelve al backoffice), **Ayuda**, el tema claro u oscuro y tu usuario (con
**Mi cuenta** y **Cerrar sesión**). En el celular esos botones son solo íconos.

Cada lote tiene su propio enlace, **/cuaderno?lote=** seguido del identificador del lote. Copia la dirección del
navegador con el lote abierto para compartirlo: quien lo abre ve ese lote, también después de ingresar.

## Conceptos

| Parte | Qué muestra |
| --- | --- |
| Índice de lotes | **Explorar · Lotes**, con la cantidad de lotes, el buscador, **Vista** y la lista: código, nombre del lote, campo · cliente y superficie, cada dato en su columna y alineado con los de las otras filas. La columna del código toma el ancho del código más largo de la lista, así el código se lee entero. |
| Ficha del lote | Cliente / campo, el nombre del lote en grande, su código y su firma comercial. |
| Sello | El círculo junto al nombre: la campaña del cultivo actual (por ejemplo "26-27") y, debajo, **Importado · sin verificar** si ese cultivo viene de la planilla, o el estado de la orden más reciente. |
| Estado actual | La fila debajo del nombre: **Cultivo actual**, **Superficie** y **Estado** (órdenes pendientes y fecha de la última orden, realizada o importada). |
| 01 / Bitácora — Historial | Todo lo que pasó en el lote en una sola lista, de lo más reciente a lo más antiguo. |
| 02 / Órdenes — Orden vigente | La orden emitida más reciente como hoja de orden: número, labor, fecha, contratista, productos y dosis, e **Imprimir / PDF**. Debajo, la **Última orden** (realizada o importada, con su estado), el último análisis de suelo y las otras órdenes emitidas. |

Tipos de entrada del **Historial**:

| Entrada | Qué significa |
| --- | --- |
| Orden de trabajo | Una orden que incluye el lote: fecha, número, labor, etapa, contratista, estado, ha trabajadas en este lote y los productos con su dosis por ha y su total en el lote (y en la orden, si tiene varios lotes). Incluye **Imprimir / PDF**. Una orden copiada de la planilla de registros tiene el estado **Importada** y la marca **Importada, sin verificar**. |
| Cultivo | Un cultivo cargado para el lote en una campaña: posición, uso (renta o servicio), variedad y rendimientos. Se ubica al final de su campaña. |
| Análisis de suelo | Un análisis del lote: fecha de muestreo, laboratorio, campaña, método y sus resultados. |
| Rotación importada | El texto de la columna de campaña de la planilla importada (por ejemplo "TRIGO/SOJA" en "CAMPAÑA 22-23"). Lleva la marca **Importado, sin verificar**: nadie lo revisó todavía. |

## Cómo se hace

**Buscar un lote desde el celular**

1. Abre **/cuaderno** o elige **Cuaderno de campo** en el menú.
2. Escribe en el buscador parte del código, del nombre del lote, del campo o del cliente. No importan mayúsculas ni
   acentos, y puedes combinar palabras.
3. Toca el lote. La ficha reemplaza al índice.
   Con **Vista**, junto a la cantidad de lotes, eliges **Lista** (la vista inicial, una fila por lote) o **Tarjetas**
   (una tarjeta del mismo tamaño por lote). La elección se guarda para tu usuario.
4. Para volver al índice toca **Índice de lotes** o el botón atrás del celular; la búsqueda se conserva.

En una pantalla ancha (computadora o TV) el índice queda a la izquierda y la ficha a la derecha, con la bitácora y las
órdenes lado a lado: toca otro lote para cambiar de ficha. En el celular todo va en una columna.

**Revisar el historial**

1. En la ficha, baja hasta **01 / Bitácora — Historial**.
2. Para ver un solo tipo de entrada toca un filtro: **Órdenes**, **Cultivos**, **Análisis** o **Rotaciones
   importadas**. **Todo** vuelve a mostrar la lista completa.
3. El historial muestra las 20 órdenes más recientes del lote y dice cuántas tiene en total ("Se muestran 20 de 340
   órdenes de este lote"). Toca **Ver más** para sumar las 20 siguientes. El filtro **Órdenes** cuenta todas las del
   lote, también las que todavía no se muestran.
4. Para imprimir una orden toca **Imprimir / PDF**; se abre en otra pestaña. La orden vigente tiene el mismo enlace en su
   hoja, en **02 / Órdenes**.

## Reglas y validaciones

- **Cultivo actual** es el de la campaña más reciente cargada para el lote. Si la planilla importada trae una campaña
  más nueva que la última cargada, muestra ese texto con la marca **Importado, sin verificar**.
- Las órdenes son las que incluyen el lote, de la más nueva a la más antigua (hasta 500; si el lote tiene más, la
  pantalla indica cuántas más antiguas están en **Órdenes de trabajo**). Su detalle se lee de a 20 con **Ver más**.
- **Estado actual** usa todas esas órdenes, aunque su detalle no se haya leído: **Última orden** es la más reciente
  realizada o importada (el estado dice cuál) y las pendientes son solo las emitidas. Una orden importada nunca cuenta
  como pendiente.
- Las rotaciones importadas se ordenan por los años de su campaña ("22-23" es 2022/23). Valen igual las dos formas en
  que la planilla se importó: columnas "CAMPAÑA 22-23" o el grupo de campañas de la primera importación; una celda que
  no es texto no se muestra. Si el dato está mal, corrígelo
  cargando el cultivo del lote en **Clientes**; la rotación importada queda como registro de la planilla.
- Si una parte no carga, la pantalla muestra el error de esa parte y el resto de la ficha sigue disponible.
- En la ficha, los nombres largos se cortan en los espacios y después de "_", "-" o "/", no en medio de una palabra.
- En el índice cada dato ocupa una sola línea: si no entra termina en "…" y la fila entera se lee al dejar el puntero
  encima. En una pantalla angosta campo · cliente va debajo del nombre; en una ancha (TV) todo va en una línea. La
  superficie solo aparece si el lote la tiene cargada.

## Preguntas abiertas

Ninguna por ahora.

## Notas técnicas

- Ruta de la web: `/cuaderno` (`web/app/cuaderno/page.jsx`, habilitada donde está el backoffice); usa el ingreso y la
  sesión del backoffice y, ya ingresado, se muestra como página propia (`FieldNotebookApp`). El ítem del menú del
  backoffice es un enlace a `/cuaderno`. El lote abierto va en el parámetro `lote` de la dirección y en el historial del
  navegador, sin recargar la página.
- API: `GET /clients`, `GET /fields` y `GET /plots` una vez al abrir; al abrir el primer lote, los catálogos (firmas,
  campañas, cultivos, labores, etapas, contratistas, insumos y laboratorios) y `GET /import-records`; por lote,
  `GET /plot-crops?plotId=`, `GET /soil-analyses?plotId=`, `GET /work-orders?plotId=<id>&limit=500` (resúmenes y
  total en `X-Total-Count`) y el detalle `GET /work-orders/{id}` de a 20 órdenes, más el de la última orden y la
  orden vigente cuando no están entre las 20 primeras.
- Las rotaciones salen del registro de procedencia del lote (`entityType` `plot`): las celdas de la fila de BASEDATOS
  cuyo encabezado empieza con "CAMPA", o el objeto `campanias` (`{"22-23": "PASTURA"}`) de la primera importación.
- Código: `web/app/backoffice/field-notebook.jsx` (pantalla), `field-notebook.mjs` (historial, estado actual y parámetro
  `lote`) y `field-notebook.css`; el buscador es el de Buscar lote (`plot-search.mjs`). La vista del índice se guarda
  en la sección `notebook-plots` de las preferencias de diseño del usuario.
