---
screen: campanas
title: Campañas
summary: Catálogo de campañas agrícolas que ordena el historial de lotes, análisis, superficies y órdenes de trabajo.
video:
reviewed: 2026-12-17
related: [lotes, analisis-de-suelo, analisis-de-semillas, superficie-por-campana, recetas, ordenes-de-trabajo]
---

# Campañas

## Para qué sirve

Una campaña es el ciclo agrícola, por ejemplo "2025/26". Agrupa los cultivos de cada lote, los análisis de suelo, la
superficie por campaña y las recetas, y se puede indicar en una OT y en un análisis de semillas.

## Conceptos

| Campo | Significado y reglas |
| --- | --- |
| Nombre | Obligatorio y único, sin distinguir mayúsculas. Usa siempre el mismo formato, por ejemplo `2025/26`, para que los listados se ordenen bien. |

Dónde se usa:

| Registro | ¿Obligatoria? |
| --- | --- |
| Cultivo por campaña de un lote | Sí |
| Análisis de suelo | Sí |
| Superficie por campaña | Sí |
| Receta | Sí |
| Orden de trabajo | No |
| Análisis de semillas | No |

## Cómo se hace

**Crear una campaña**

1. Escribe el nombre en "Nueva campaña".
2. Pulsa **Crear campaña**.

**Corregir un nombre**

1. Pulsa **Editar**, corrige y pulsa **Guardar cambios**.

**Dar de baja, reactivar o eliminar una campaña**

1. Pulsa **Editar** en la campaña.
2. Al pie del formulario, en **Más acciones**, están **Dar de baja** (o **Reactivar**, si ya está de baja) y **Eliminar**,
   lejos de **Guardar cambios**. Cada una pide confirmar; **Cancelar** o Escape cierran la confirmación sin cambiar nada.
3. **Dar de baja** ("¿Dar de baja ...? Dejará de ofrecerse al cargar datos nuevos; su historia se conserva."): la campaña deja
   de ofrecerse para elegir en datos nuevos y todo lo que ya lo usa se conserva. En el listado se oculta: marca **Mostrar dados de baja**, arriba del listado, para verlo con la etiqueta **De baja** (la casilla vale solo para esta sesión del navegador). **Reactivar** lo vuelve a ofrecer.
4. **Eliminar** ("¿Eliminar ...? Esta acción no se puede deshacer.") lo borra para siempre y solo funciona si nada lo usa.

## Reglas y validaciones

| Situación | Mensaje |
| --- | --- |
| Nombre vacío | Indica el nombre. |
| Nombre ya usado | Ya existe un registro con ese nombre. |
| Otra persona guardó antes | Otra persona modificó este registro. Actualiza antes de guardar. |

- El historial de cultivos de un lote se ordena por el nombre de la campaña, de la más reciente a la más antigua; un
  formato distinto entre campañas desordena ese historial.

- **Eliminar** un registro que algo usa responde "No se puede eliminar porque está en uso. Puedes darlo de baja."
- Para una referencia nueva solo se ofrecen registros activos. Al editar, una referencia que ya estaba y se dio de baja se
  muestra con "(de baja)" y se puede guardar sin cambiarla. Si eliges uno dado de baja (por ejemplo, desde otra
  pestaña): "Elegiste un registro dado de baja. Reactívalo o elige otro."

## Preguntas abiertas

Ninguna por ahora.

## Notas técnicas

- Rutas: `GET/POST /campaigns`, `PUT /campaigns/{id}` (con `revision`).
- Tabla: `campaigns` (nombre único `lower(name)`). Migración `004_agronomy.sql`.
- Código: `web/app/backoffice/catalogs.jsx`, `schema.mjs`; dominio `CampaignCatalog.cs`.
- Baja y borrado (round-polish S8): `PUT /<ruta>/{id}/active` con `{ active, revision }` y `DELETE /<ruta>/{id}?revision=n`
  para `campaigns`; 409 "In use" si algo lo referencia. Pantalla: `record-actions.jsx` y `lifecycle.mjs`.
