---
screen: recetas
title: Recetas
summary: Planes internos de tratamiento por lote y campaña con sus líneas de producto; no son prescripciones oficiales.
video:
reviewed: 2026-12-17
related: [lotes, campanas, labores, ordenes-de-trabajo]
---

# Recetas

## Para qué sirve

Una receta es un **plan interno de tratamiento** para un lote en una campaña: qué labor, en qué etapa, con qué uso
objetivo y qué productos y dosis. Sirve para planificar.

Una receta **no es una prescripción oficial emitida** (no es una receta agronómica digital) y **no prueba que la labor
se haya realizado**. Lo que se ejecuta en el campo se registra con una orden de trabajo.

El menú tiene dos entradas: **Recetas** (la cabecera) y **Líneas de receta** (los productos de cada receta).

## Conceptos

**Receta**

| Campo | Significado y reglas |
| --- | --- |
| Lote | Obligatorio. Solo al crear. |
| Campaña | Obligatoria. Solo al crear. |
| Labor | Obligatoria. Solo al crear. |
| Etapa del ciclo | Presiembra, Preemergencia o Postemergencia. Es una lista fija propia, no el catálogo de Etapas. |
| Uso objetivo | Obligatorio, hasta 200 caracteres, por ejemplo "Barbecho". |
| Ingeniero responsable | Obligatorio, texto libre hasta 200 caracteres. |

**Línea de receta**

| Campo | Significado y reglas |
| --- | --- |
| Receta | Obligatoria. Solo al crear. |
| Producto | Obligatorio, texto libre (no usa el catálogo de Insumos por ahora). |
| Dosis | Obligatoria. Mayor que cero, hasta 4 decimales. |
| Unidad | Obligatoria, por ejemplo `L/ha`. |

## Cómo se hace

**Crear una receta**

1. Entra en **Recetas**.
2. Elige lote, campaña y labor.
3. Elige la etapa del ciclo, escribe el uso objetivo y el ingeniero responsable.
4. Pulsa **Crear receta**.

**Agregar productos a una receta**

1. Entra en **Líneas de receta**.
2. Elige la **Receta** y completa producto, dosis y unidad.
3. Pulsa **Crear línea de receta**. Repite por cada producto.

**Responder la pregunta para los ingenieros**

Arriba del formulario de **Recetas** y de **Líneas de receta** hay una nota amarilla, "Pregunta para los ingenieros", con una pregunta abierta (Q24: si una receta es fija o cambia con el tiempo, y si la herramienta hace falta) y las respuestas ya
cargadas, cada una con las iniciales y el nombre de quien respondió y la fecha (dd/mm/aaaa).

1. Escribe tu respuesta en **Tu respuesta** (hasta 2000 caracteres).
2. Pulsa **Responder**. La respuesta queda guardada en la app y se agrega al final de la nota; no se edita ni se borra.
3. Las dos pantallas comparten la misma nota: una respuesta cargada en una se ve en la otra.
4. **Ocultar nota** la pliega y **Ver nota (N respuestas)** la vuelve a abrir. Este navegador recuerda tu elección
   para esa pregunta.

**Corregir**

1. Pulsa **Editar** en el registro. En una receta cambian etapa, uso objetivo y responsable; en una línea, producto,
   dosis y unidad.
2. Pulsa **Guardar cambios**.

**Dar de baja, reactivar o eliminar una receta**

1. Pulsa **Editar** en la receta.
2. Al pie del formulario, en **Más acciones**, están **Dar de baja** (o **Reactivar**, si ya está de baja) y **Eliminar**,
   lejos de **Guardar cambios**. Cada una pide confirmar; **Cancelar** o Escape cierran la confirmación sin cambiar nada.
3. **Dar de baja** ("¿Dar de baja ...? Dejará de ofrecerse al cargar datos nuevos; su historia se conserva."): la receta deja
   de ofrecerse para elegir en datos nuevos y todo lo que ya lo usa se conserva. En el listado se oculta: marca **Mostrar dados de baja**, arriba del listado, para verlo con la etiqueta **De baja** (la casilla vale solo para esta sesión del navegador). **Reactivar** lo vuelve a ofrecer.
4. **Eliminar** ("¿Eliminar ...? Esta acción no se puede deshacer.") lo borra para siempre y solo funciona si nada lo usa.

**Eliminar una línea de receta**

1. Pulsa **Editar** en la línea, en **Líneas de receta**.
2. Al pie del formulario, en **Más acciones**, pulsa **Eliminar** y confirma ("¿Eliminar ...? Esta acción no se puede
   deshacer."). **Cancelar** o Escape cierran la confirmación sin cambiar nada. El listado se actualiza y aparece
   "Se eliminó ...".

## Reglas y validaciones

| Situación | Mensaje |
| --- | --- |
| Uso objetivo vacío | Indica el uso objetivo. |
| Ingeniero responsable vacío | Indica el ingeniero responsable. |
| Etapa fuera de la lista | Elige una etapa válida. |
| Producto vacío | Indica el producto. |
| Dosis en cero, negativa o con más de 4 decimales | La dosis debe ser mayor que cero y tener hasta 4 decimales. |
| Unidad vacía | Indica la unidad. |
| Faltan registros relacionados | Primero crea los registros relacionados: lote, campaña, labor. |
| Respuesta vacía o de más de 2000 caracteres | El botón **Responder** queda desactivado; si la API la rechaza: "Escribe una respuesta de hasta 2000 caracteres." |

- **Eliminar** un registro que algo usa responde "No se puede eliminar porque está en uso. Puedes darlo de baja."
- Para una referencia nueva solo se ofrecen registros activos. Al editar, una referencia que ya estaba y se dio de baja se
  muestra con "(de baja)" y se puede guardar sin cambiarla. Si eliges uno dado de baja (por ejemplo, desde otra
  pestaña): "Elegiste un registro dado de baja. Reactívalo o elige otro."

## Preguntas abiertas

- Q11: cómo se relaciona una OT con la receta agronómica digital, si toda OT necesita una y quién la emite
  ([preguntas](../engineer-questions.md)).
- Q24: si una receta es fija o cambia con el tiempo, y si la herramienta hace falta o puede prescindirse. Se
  responde en la nota amarilla de Recetas o de Líneas de receta.

## Notas técnicas

- Rutas: `GET/POST /recipes`, `PUT /recipes/{id}`; `GET/POST /recipe-lines`, `PUT /recipe-lines/{id}` (con
  `revision`).
- Tablas: `recipes` (etapa con lista fija propia), `recipe_lines`. Migración `004_agronomy.sql`.
- Pantallas con el editor genérico: `web/app/backoffice/generic.jsx`; dominio `RecipeService.cs`.
- Baja y borrado (round-polish S8): `PUT /<ruta>/{id}/active` con `{ active, revision }` y `DELETE /<ruta>/{id}?revision=n`
  para `recipes`; 409 "In use" si algo lo referencia. Pantalla: `record-actions.jsx` y `lifecycle.mjs`.
- Borrado (round-polish S8): `DELETE /<ruta>/{id}?revision=n` para `recipe-lines`. Pantalla: `record-actions.jsx` y `lifecycle.mjs`.
