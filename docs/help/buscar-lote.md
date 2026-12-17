---
screen: buscar-lote
title: Buscar lote
summary: Encuentra cualquier lote por código, nombre, campo o cliente y mira sus cultivos, análisis de suelo y órdenes de trabajo, también desde el celular.
video:
reviewed: 2026-12-17
related: [lotes, clientes, analisis-de-suelo, ordenes-de-trabajo, impresion-ot]
---

# Buscar lote

## Para qué sirve

Es la herramienta para el campo: desde el celular encuentras un lote en segundos y ves lo que necesitas saber de él sin
recorrer Clientes → campo → lote. Abre directamente en la dirección **/lotes** (guárdala en la pantalla de inicio del
celular) y también desde el menú, debajo de **Órdenes de trabajo**.

Si entras por /lotes, después de ingresar se abre esta pantalla; si entras por /backoffice, se abre Órdenes de trabajo.

## Conceptos

| Dato | Qué muestra |
| --- | --- |
| Tarjeta de resultado | Código y nombre del lote, campo · cliente y la superficie en ha. Todas las tarjetas tienen el mismo tamaño: un texto largo termina en "…" y se lee entero al dejar el puntero encima. |
| Ficha del lote | Arriba, en una fila, **Datos del lote**, **Cultivos por campaña** y **Análisis de suelo**; debajo, las **Órdenes de trabajo** a todo el ancho de la pantalla. |
| Datos del lote | Cliente, firma comercial, campo, código y superficie, cada dato en una línea. |
| Cultivos por campaña | Campaña, cultivo, posición, uso (renta o servicio), variedad y rendimientos cargados, de la campaña más reciente a la más antigua. |
| Análisis de suelo | Los 5 más recientes: fecha de muestreo, campaña, laboratorio, método y algunos parámetros con su unidad. |
| Órdenes de trabajo | Las órdenes que incluyen el lote, de la más nueva a la más antigua, una fila por orden: **Nº** (el número en negrita y, a continuación, la firma), **Fecha**, **Labor**, **Etapa**, **Contratista**, **Superficie** (ha trabajadas en este lote), **Insumos**, **Estado** e **Imprimir / PDF**. Cada orden muestra un solo estado; una orden copiada de la planilla de registros dice **Importada, sin verificar**. |
| Insumos | Los dos primeros productos de la orden con su dosis por ha y, si tiene más, cuántos faltan: "Glifosato 2 L/ha · Atrazina 1,5 kg/ha +2". Al dejar el puntero encima se leen todos. |

## Cómo se hace

**Buscar un lote**

1. Abre **/lotes** o elige **Buscar lote** en el menú.
2. Escribe en el buscador parte del código, del nombre del lote, del campo o del cliente. No importan mayúsculas ni
   acentos, y puedes combinar palabras: "norte 3" encuentra el lote 3 del campo Norte.
3. Los resultados cambian mientras escribes. Si hay más de 50, la pantalla te pide que refines la búsqueda.
4. Con **Vista**, junto a la cantidad de lotes, eliges **Tarjetas** (la vista inicial) o **Lista**, una fila por lote
   con tres columnas alineadas en todas las filas: código y nombre, campo · cliente (centrado en su columna) y
   superficie.
   La elección se guarda para tu usuario.

**Ver un lote**

1. Toca la tarjeta del lote.
2. Revisa sus datos, cultivos, análisis y órdenes. Para imprimir una orden, toca **Imprimir / PDF**.
3. Con **Vista**, junto al título **Órdenes de trabajo**, eliges **Lista** (la vista inicial, una fila por orden con las
   columnas alineadas) o **Tarjetas** (una tarjeta del mismo tamaño por orden, con los mismos datos). La elección se
   guarda para tu usuario. En el celular la lista muestra cada orden como un bloque con el nombre de cada dato.
4. Para volver a los resultados toca **Resultados** o el botón atrás del celular; la búsqueda se conserva.

**Editar el lote**

1. En la ficha del lote toca **Ver en Clientes**.
2. Se abre el lote dentro de Clientes, donde editas sus datos, sus cultivos y sus análisis de suelo.

## Reglas y validaciones

- Esta pantalla solo consulta: no crea ni modifica datos.
- Un código exacto aparece primero; después, los lotes ordenados por cliente, campo y código.
- Se muestran las 20 órdenes más recientes del lote y cuántas tiene en total ("Se muestran 20 de 340 órdenes");
  **Cargar más** suma las 20 siguientes. Se leen hasta 500; si el lote tiene más, la pantalla indica cuántas más antiguas
  están en **Órdenes de trabajo**.
- Si un dato no carga, la sección muestra el error y el resto de la ficha sigue disponible.
- Un texto que no entra en su columna termina en "…" y se lee entero al dejar el puntero encima; las palabras nunca se
  cortan letra por letra.

## Preguntas abiertas

Ninguna por ahora.

## Notas técnicas

- Rutas de la web: `/lotes` (`web/app/lotes/page.jsx`, habilitada donde está el backoffice); `/` redirige a
  `/backoffice` donde la demostración local está apagada (`deployment.mjs` `rootDestination`).
- API: `GET /clients`, `GET /fields` y `GET /plots` una vez al abrir; al abrir un lote, `GET /plot-crops?plotId=`,
  `GET /soil-analyses?plotId=`, `GET /work-orders?plotId=<id>&limit=500` (total en `X-Total-Count`) y el detalle
  `GET /work-orders/{id}` de a 20 órdenes, más los catálogos de firmas, campañas, cultivos, labores, laboratorios,
  etapas, contratistas e insumos.
- Código: `web/app/backoffice/plot-search.jsx` (pantalla) y `plot-search.mjs` (búsqueda sin acentos ni mayúsculas,
  límite de 50 resultados); las filas de órdenes salen de `plotOrderRows` en `field-notebook.mjs`. La vista de las
  órdenes se guarda en la sección `plot-orders` de las preferencias de diseño del usuario.
