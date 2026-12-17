---
screen: proveedores
title: Proveedores
summary: Proveedores de insumos y de servicios, con sus contactos, los clientes que les compran y sus precios de referencia.
video:
reviewed: 2026-12-17
related: [clientes, insumos, comparacion-de-presupuestos, analisis-de-suelo, analisis-de-semillas, contratistas]
---

# Proveedores

## Para qué sirve

Reúne a las firmas donde los clientes compran insumos y a los proveedores de servicios: laboratorios de suelos y de
semillas, plataformas virtuales y otros. De cada uno guardas sus contactos de ventas y técnicos, qué clientes le
compran y, para los de insumos, sus precios de referencia por insumo. Los contratistas siguen en su propio catálogo.

## Conceptos

**Proveedor**

| Campo | Significado y reglas |
| --- | --- |
| Nombre | Obligatorio y único, sin distinguir mayúsculas. |
| Tipo | Insumos, Laboratorio de suelos, Laboratorio de semillas, Plataforma virtual u Otro. Por defecto Insumos. |
| CUIT | Opcional. 11 dígitos, con o sin guiones. Único: dos proveedores no pueden tener el mismo CUIT. |
| Teléfono | Opcional. Solo números, espacios y + - ( ), con al menos 6 dígitos; otros caracteres no se escriben. |
| Email | Opcional. Un texto, un único `@` y un dominio con al menos un punto que termina en dos o más letras, sin espacios (por ejemplo `nombre@empresa.com.ar`). |
| Sitio web | Opcional. Una dirección sin espacios, hasta 200 caracteres. |
| Notas | Opcional. |

El formulario sigue ese orden: Nombre; Tipo y CUIT; Teléfono, Email y Sitio web; Notas.

Mientras escribes el CUIT, el formulario avisa si otro proveedor ya lo tiene (por ejemplo "Ya existe un proveedor con
este CUIT: Agro Ejemplo.", con el nombre de ese proveedor) y no deja guardar hasta que lo cambies. Mientras escribes un
email, el formulario avisa si el formato no es válido; el aviso se va cuando el email queda bien.

El tipo decide dónde aparece el proveedor: los laboratorios de suelos en Análisis de suelo, los de semillas en Análisis
de semillas y los de insumos en los presupuestos y los precios de referencia.

**Contacto**: una persona del proveedor.

| Campo | Significado y reglas |
| --- | --- |
| Nombre | Obligatorio. |
| Rol | Ventas, Técnico u Otro. Por defecto Ventas. |
| Teléfono | Opcional. Solo números, espacios y + - ( ), con al menos 6 dígitos; otros caracteres no se escriben. |
| Notas | Opcional. |
| Email | Opcional. Un texto, un único `@` y un dominio con al menos un punto que termina en dos o más letras, sin espacios (por ejemplo `nombre@empresa.com.ar`). |

Un contacto no cambia de proveedor.

**Cliente que le compra**: vínculo entre un cliente y un proveedor. Cada par se vincula una sola vez. Se ve desde los
dos lados: en el proveedor ("Clientes que le compran") y en el cliente ("Proveedores del cliente").

**Precio de referencia**: solo para proveedores de tipo Insumos.

| Campo | Significado y reglas |
| --- | --- |
| Insumo | Obligatorio, del catálogo de insumos. |
| Precio | Obligatorio. Mayor que cero, hasta 4 decimales. |
| Moneda | ARS (pesos) o USD (dólares). |
| Unidad | Opcional. Vacía toma la unidad del insumo; sigue al insumo mientras no la cambies a mano. |
| Vigente desde | Obligatoria. Fecha desde la que rige el precio. |
| Notas | Opcional. |

Los precios se listan del más reciente al más antiguo. En Insumos, al editar un insumo ves el último precio de cada
proveedor.

## Cómo se hace

**Crear un proveedor**

1. Completa el formulario "Nuevo proveedor" y elige el **Tipo**.
2. Pulsa **Crear proveedor**.

**Filtrar y abrir un proveedor**

1. Elige un **Tipo** para filtrar, o escribe en **Buscar** (nombre, CUIT, email o tipo).
2. Pulsa **Ver detalle**.

**Agregar un contacto**

1. Abre el proveedor; el formulario de la derecha pasa a "Nuevo contacto".
2. Completa nombre, rol y datos, y pulsa **Crear contacto**.

**Vincular un cliente**

1. Abre el proveedor y busca **Clientes que le compran**.
2. Elige el cliente en **Agregar cliente** y pulsa **Vincular**. **Quitar** deshace el vínculo.

**Cargar un precio de referencia**

1. Abre un proveedor de tipo Insumos y pulsa **Nuevo precio**.
2. Elige el insumo, escribe el precio, la moneda y la fecha de vigencia.
3. Pulsa **Crear precio**. Para un precio nuevo del mismo insumo, crea otro con otra fecha en lugar de editar el
   anterior: así queda el historial.

**Dar de baja, reactivar o eliminar un proveedor o un contacto**

1. Pulsa **Editar** en el proveedor o el contacto.
2. Al pie del formulario, en **Más acciones**, están **Dar de baja** (o **Reactivar**, si ya está de baja) y **Eliminar**,
   lejos de **Guardar cambios**. Cada una pide confirmar; **Cancelar** o Escape cierran la confirmación sin cambiar nada.
3. **Dar de baja** ("¿Dar de baja ...? Dejará de ofrecerse al cargar datos nuevos; su historia se conserva."): el proveedor o el contacto deja
   de ofrecerse para elegir en datos nuevos y todo lo que ya lo usa se conserva. En el listado se oculta: marca **Mostrar dados de baja**, arriba del listado, para verlo con la etiqueta **De baja** (la casilla vale solo para esta sesión del navegador). **Reactivar** lo vuelve a ofrecer.
4. **Eliminar** ("¿Eliminar ...? Esta acción no se puede deshacer.") lo borra para siempre y solo funciona si nada lo usa.

## Reglas y validaciones

Si al guardar aparece "Revisa el campo marcado antes de guardar." (o "Revisa los N campos marcados..."), el aviso se ve
debajo de la barra del formulario y puedes cerrarlo con la × ("Cerrar aviso"): se borran el aviso y los mensajes de los campos, y lo que escribiste queda como
estaba.

| Situación | Mensaje |
| --- | --- |
| Nombre vacío | Indica el nombre. |
| Nombre ya usado | Ya existe un registro con ese nombre. |
| Tipo inválido | Elige un tipo de proveedor válido. |
| Rol de contacto inválido | Elige el rol del contacto: Ventas, Técnico u Otro. |
| CUIT ya usado por otro proveedor (al escribirlo) | Ya existe un proveedor con este CUIT: Agro Ejemplo. (con el nombre del proveedor) |
| CUIT ya usado por otro proveedor (al guardar) | Ya existe un proveedor con este CUIT. |
| Teléfono con menos de 6 dígitos o con otros caracteres | Escribe un teléfono válido: al menos 6 números; también admite espacios y + - ( ). |
| CUIT, email o sitio web inválidos | El CUIT debe tener 11 dígitos. / Escribe un email válido, por ejemplo nombre@empresa.com.ar. / El sitio web no puede tener espacios. |
| Cliente ya vinculado | Ese proveedor ya está vinculado a este cliente. |
| Precio en cero o negativo | El precio debe ser mayor que cero y tener hasta 4 decimales. |
| Moneda inválida | Elige la moneda: ARS o USD. |
| Sin fecha de vigencia | Indica desde cuándo rige el precio. |
| Sin insumo | Elige un insumo. |
| Faltan insumos | Primero crea insumos en su catálogo. |

- **Eliminar** un registro que algo usa responde "No se puede eliminar porque está en uso. Puedes darlo de baja."
- Para una referencia nueva solo se ofrecen registros activos. Al editar, una referencia que ya estaba y se dio de baja se
  muestra con "(de baja)" y se puede guardar sin cambiarla. Si eliges uno dado de baja (por ejemplo, desde otra
  pestaña): "Elegiste un registro dado de baja. Reactívalo o elige otro."
- Un proveedor dado de baja no se ofrece para vincular a un cliente ni para un presupuesto nuevo; sus vínculos, precios y
  presupuestos se conservan. Al eliminar el proveedor que tienes abierto, la pantalla vuelve al listado.

## Preguntas abiertas

- Q19: si los precios se comparan con o sin IVA y en qué moneda ([preguntas](../engineer-questions.md)).
- Q20: si los "precios de referencia" son propios por insumo, de cada proveedor o ambos. Hoy existen los dos: el costo
  de referencia del insumo y los precios fechados de cada proveedor.

## Notas técnicas

- Rutas: `GET /providers?kind=`, `POST /providers`, `PUT /providers/{id}`; `GET /provider-contacts?providerId=`,
  `POST /provider-contacts`, `PUT /provider-contacts/{id}`; `GET /client-providers?clientId=|providerId=`,
  `POST /client-providers` (409 "Duplicate link"), `DELETE /client-providers/{id}` (204);
  `GET /provider-prices?providerId=|inputId=`, `POST /provider-prices`, `PUT /provider-prices/{id}`.
- Tablas: `providers`, `provider_contacts`, `client_providers` (único por cliente y proveedor), `provider_prices`
  (`numeric(14,4)`). Migración `011_providers_and_quotes.sql`.
- Un proveedor reúne proveedores de insumos y de servicios; los contratistas quedan aparte (decisión L2 de
  `odd/tasks/analyses-and-providers.md`).
- Código: `web/app/backoffice/providers.jsx`, `providers.mjs`; dominio `ProviderService.cs`.
- Baja y borrado (round-polish S8): `PUT /<ruta>/{id}/active` con `{ active, revision }` y `DELETE /<ruta>/{id}?revision=n`
  para `providers`, `provider-contacts`; 409 "In use" si algo lo referencia. Pantalla: `record-actions.jsx` y `lifecycle.mjs`.
