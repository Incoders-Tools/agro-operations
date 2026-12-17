---
screen: insumos
title: Insumos
summary: Catálogo de productos que se aplican en las labores, con categoría, formulación, orden de mezcla y rango de dosis.
video:
reviewed: 2026-12-17
related: [ordenes-de-trabajo, proveedores, comparacion-de-presupuestos, procedencia]
---

# Insumos

## Para qué sirve

Es el catálogo de productos que se aplican en una labor: fertilizantes, fitosanitarios, coadyuvantes, curasemillas y
otros. Cada línea de insumo de una OT sale de aquí, y con este catálogo el sistema advierte dosis fuera de rango y marca
los productos que requieren cono hueco.

## Conceptos

| Campo | Significado y reglas |
| --- | --- |
| Nombre comercial | Obligatorio y único, sin distinguir mayúsculas. |
| Principio activo | Opcional. |
| Concentración | Opcional, por ejemplo `48 %`. |
| Formulación | Opcional. Abreviatura, por ejemplo `SC`, `EC`, `WG`. |
| Orden de mezcla | Opcional. Entero de 1 a 20: en qué orden se agrega el producto al tanque. |
| Categoría | Opcional (ver tabla). |
| Unidad | Obligatoria, por ejemplo `L`, `kg`, `cc`. Los litros se muestran como `L` y `L/ha`. |
| Dosis mín./ha | Dosis mínima por hectárea. Opcional. Mayor que cero, hasta 4 decimales. |
| Dosis máx./ha | Dosis máxima por hectárea. Opcional. Mayor que cero, hasta 4 decimales; no menor que la mínima. |
| Costo de referencia | Opcional. Cero o positivo, hasta 4 decimales. |
| Requiere cono hueco | Marca los productos que deben aplicarse con pastillas de cono hueco. |

**Categorías**: Fertilizante, Herbicida, Insecticida, Fungicida, Coadyuvante, Curasemilla, Bioestimulante, Terápico de
semillas e Inoculante.

**Formulación y orden de mezcla**: en la OT impresa el producto sale con su formulación y "orden de mezcla N". Los
nombres importados de la planilla ya traen ambos entre paréntesis, por ejemplo "Producto A (3 SC)"; en ese caso no se
repiten.

**Rango de dosis**: es una referencia. Si una OT usa una dosis fuera del rango, la OT lo advierte pero la guarda tal
cual: el sistema nunca cambia una dosis solo.

**Cono hueco**: la OT impresa marca esos productos con "Cono hueco" y agrega una nota.

**Insumos importados**: los insumos cargados desde la planilla quedan como "Importado, sin verificar" en Procedencia.
Algunos llegaron sin rango de dosis porque el nombre de la planilla de dosis no coincidía exactamente; revisa el rango
antes de confiar en las advertencias.

**Precios de referencia**: al editar un insumo, debajo del formulario se ve el último precio de cada proveedor. Los
precios se cargan desde Proveedores.

## Cómo se hace

**Crear un insumo**

1. Completa el formulario "Nuevo insumo". Solo el nombre comercial y la unidad son obligatorios.
2. Pulsa **Crear insumo**.

**Buscar y corregir un insumo**

1. Escribe en **Buscar** parte del nombre comercial o del principio activo.
2. Pulsa **Editar**, corrige y pulsa **Guardar cambios**.
3. Para verificar un insumo importado, revisa principio activo, unidad, rango de dosis y orden de mezcla contra la
   etiqueta del producto.

**Dar de baja, reactivar o eliminar un insumo**

1. Pulsa **Editar** en el insumo.
2. Al pie del formulario, en **Más acciones**, están **Dar de baja** (o **Reactivar**, si ya está de baja) y **Eliminar**,
   lejos de **Guardar cambios**. Cada una pide confirmar; **Cancelar** o Escape cierran la confirmación sin cambiar nada.
3. **Dar de baja** ("¿Dar de baja ...? Dejará de ofrecerse al cargar datos nuevos; su historia se conserva."): el insumo deja
   de ofrecerse para elegir en datos nuevos y todo lo que ya lo usa se conserva. En el listado se oculta: marca **Mostrar dados de baja**, arriba del listado, para verlo con la etiqueta **De baja** (la casilla vale solo para esta sesión del navegador). **Reactivar** lo vuelve a ofrecer.
4. **Eliminar** ("¿Eliminar ...? Esta acción no se puede deshacer.") lo borra para siempre y solo funciona si nada lo usa.

## Reglas y validaciones

Si al guardar aparece "Revisa el campo marcado antes de guardar." (o "Revisa los N campos marcados..."), el aviso se ve
debajo de la barra del formulario y puedes cerrarlo con la × ("Cerrar aviso"): se borran el aviso y los mensajes de los campos, y lo que escribiste queda como
estaba.

| Situación | Mensaje |
| --- | --- |
| Nombre comercial vacío | Indica el nombre comercial. |
| Nombre ya usado | Ya existe un registro con ese nombre. |
| Unidad vacía | Indica la unidad. |
| Orden de mezcla fuera de 1 a 20 | El orden de mezcla debe estar entre 1 y 20. |
| Dosis mínima o máxima en cero, negativa o con más de 4 decimales | La dosis mínima (o máxima) debe ser mayor que cero y tener hasta 4 decimales. |
| Mínima mayor que la máxima | La dosis mínima no puede superar la máxima. |
| Costo de referencia negativo | El costo de referencia debe ser cero o positivo, con hasta 4 decimales. |
| Categoría inválida | La categoría no es válida. |

- Cambiar la unidad de un insumo no cambia las OT emitidas: cada línea guarda la unidad del momento en que se emitió.

- **Eliminar** un registro que algo usa responde "No se puede eliminar porque está en uso. Puedes darlo de baja."
- Para una referencia nueva solo se ofrecen registros activos. Al editar, una referencia que ya estaba y se dio de baja se
  muestra con "(de baja)" y se puede guardar sin cambiarla. Si eliges uno dado de baja (por ejemplo, desde otra
  pestaña): "Elegiste un registro dado de baja. Reactívalo o elige otro."

## Preguntas abiertas

- Q10: si se debe advertir cuando un insumo choca con el evento genético del cultivo ([preguntas](../engineer-questions.md)).
- Q14: stock de productos por cliente.
- Q20: precios de referencia propios frente a precios de cada proveedor.

## Notas técnicas

- Rutas: `GET/POST /inputs`, `PUT /inputs/{id}` (con `revision`); precios por insumo en
  `GET /provider-prices?inputId=`.
- Tabla: `inputs` (nombre único `lower(commercial_name)`). Migraciones `006_catalogs.sql`, `010_reference_alignment.sql`
  (categoría inoculante).
- Carga desde la planilla: `tools/import-workbook.ps1` (ver Procedencia).
- Código: `web/app/backoffice/catalogs.jsx`, `schema.mjs`; dominio `InputCatalog.cs`.
- Baja y borrado (round-polish S8): `PUT /<ruta>/{id}/active` con `{ active, revision }` y `DELETE /<ruta>/{id}?revision=n`
  para `inputs`; 409 "In use" si algo lo referencia. Pantalla: `record-actions.jsx` y `lifecycle.mjs`.
