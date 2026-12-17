---
screen: etapas
title: Etapas
summary: Momentos del ciclo del cultivo en que ocurre una labor, ordenados por su número de orden.
video:
reviewed: 2026-12-17
related: [labores, ordenes-de-trabajo]
---

# Etapas

## Para qué sirve

Una etapa es **cuándo** ocurre una labor en el ciclo del cultivo, por ejemplo "Barbecho" o "Postemergencia". Es
opcional en la OT y sale impresa junto a la labor. Separar labor y etapa evita tener una labor por cada combinación
(por ejemplo "Pulverización terrestre" + "Barbecho" en lugar de "Pulverización terrestre barbecho").

## Conceptos

| Campo | Significado y reglas |
| --- | --- |
| Nombre | Obligatorio y único, sin distinguir mayúsculas. |
| Orden | Obligatorio. Número entero: posición de la etapa en el ciclo; el listado se ordena por este número. |

El catálogo viene precargado con Barbecho, Presiembra, Preemergencia, Postemergencia, Postsiembra, Prefloración y
Postfloración.

## Cómo se hace

**Crear una etapa**

1. Completa nombre y orden en "Nueva etapa".
2. Pulsa **Crear etapa**.

**Reordenar**

1. Pulsa **Editar** en la etapa.
2. Cambia el **Orden** y guarda. Para intercalar una etapa, usa un número entre los existentes o renumera las demás.

**Dar de baja, reactivar o eliminar una etapa**

1. Pulsa **Editar** en la etapa.
2. Al pie del formulario, en **Más acciones**, están **Dar de baja** (o **Reactivar**, si ya está de baja) y **Eliminar**,
   lejos de **Guardar cambios**. Cada una pide confirmar; **Cancelar** o Escape cierran la confirmación sin cambiar nada.
3. **Dar de baja** ("¿Dar de baja ...? Dejará de ofrecerse al cargar datos nuevos; su historia se conserva."): la etapa deja
   de ofrecerse para elegir en datos nuevos y todo lo que ya lo usa se conserva. En el listado se oculta: marca **Mostrar dados de baja**, arriba del listado, para verlo con la etiqueta **De baja** (la casilla vale solo para esta sesión del navegador). **Reactivar** lo vuelve a ofrecer.
4. **Eliminar** ("¿Eliminar ...? Esta acción no se puede deshacer.") lo borra para siempre y solo funciona si nada lo usa.

## Reglas y validaciones

| Situación | Mensaje |
| --- | --- |
| Nombre vacío | Indica el nombre. |
| Nombre ya usado | Ya existe un registro con ese nombre. |
| Otra persona guardó antes | Otra persona modificó este registro. Actualiza antes de guardar. |

- Las recetas usan su propia lista fija de tres etapas (Presiembra, Preemergencia, Postemergencia), no este catálogo.

- **Eliminar** un registro que algo usa responde "No se puede eliminar porque está en uso. Puedes darlo de baja."
- Para una referencia nueva solo se ofrecen registros activos. Al editar, una referencia que ya estaba y se dio de baja se
  muestra con "(de baja)" y se puede guardar sin cambiarla. Si eliges uno dado de baja (por ejemplo, desde otra
  pestaña): "Elegiste un registro dado de baja. Reactívalo o elige otro."

## Preguntas abiertas

- Q3: OT con dos etapas en la planilla. Hoy, una etapa por OT ([preguntas](../engineer-questions.md)).

## Notas técnicas

- Rutas: `GET/POST /stages`, `PUT /stages/{id}` (con `revision`).
- Tabla: `stages` (nombre único `lower(name)`, `sort_order`). Migración `006_catalogs.sql`.
- Código: `web/app/backoffice/catalogs.jsx`, `schema.mjs`; dominio `StageCatalog.cs`.
- Baja y borrado (round-polish S8): `PUT /<ruta>/{id}/active` con `{ active, revision }` y `DELETE /<ruta>/{id}?revision=n`
  para `stages`; 409 "In use" si algo lo referencia. Pantalla: `record-actions.jsx` y `lifecycle.mjs`.
