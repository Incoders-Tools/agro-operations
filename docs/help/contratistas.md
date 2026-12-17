---
screen: contratistas
title: Contratistas
summary: Catálogo de quienes realizan las labores de las órdenes de trabajo, con sus datos de contacto.
video:
reviewed: 2026-12-17
related: [ordenes-de-trabajo, proveedores, procedencia]
---

# Contratistas

## Para qué sirve

Lista a quienes ejecutan las labores en el campo. Cada OT lleva un contratista, y su nombre sale impreso en la OT. Los
contratistas son un catálogo propio, separado de Proveedores, porque las OT los referencian. Se abre desde el menú en
**Catálogos → Contratistas**, junto a Proveedores, porque se cargan pocas veces y casi no se editan.

## Conceptos

| Campo | Significado y reglas |
| --- | --- |
| Nombre | Obligatorio y único, sin distinguir mayúsculas. |
| CUIT | Opcional. 11 dígitos, con o sin guiones. |
| Teléfono | Opcional. Solo números, espacios y + - ( ), con al menos 6 dígitos; otros caracteres no se escriben. |
| Email | Opcional. Un texto, un único `@` y un dominio con al menos un punto que termina en dos o más letras, sin espacios (por ejemplo `nombre@empresa.com.ar`). |
| Sitio web | Opcional. Una dirección sin espacios, hasta 200 caracteres, por ejemplo `www.ejemplo.com.ar`. En el listado es un enlace. |
| Notas | Opcional. |
| Equipo propio | Marca que la maquinaria es del propio cliente (`PROPIO` en la planilla). La OT impresa lo indica. |

El catálogo trae precargado el contratista "Propio". Los contratistas importados de la planilla quedan como
"Importado, sin verificar" en Procedencia.

## Cómo se hace

**Crear un contratista**

1. Completa el formulario "Nuevo contratista".
2. Pulsa **Crear contratista**.

**Responder la pregunta para los ingenieros**

Arriba del formulario hay una nota amarilla, "Pregunta para los ingenieros", con una pregunta abierta (Q23: si un contratista ofrece una o más labores) y las respuestas ya
cargadas, cada una con las iniciales y el nombre de quien respondió y la fecha (dd/mm/aaaa).

1. Escribe tu respuesta en **Tu respuesta** (hasta 2000 caracteres).
2. Pulsa **Responder**. La respuesta queda guardada en la app y se agrega al final de la nota; no se edita ni se borra.
3. **Ocultar nota** la pliega y **Ver nota (N respuestas)** la vuelve a abrir. Este navegador recuerda tu elección
   para esa pregunta.

**Buscar y editar**

1. Escribe en **Buscar** parte del nombre o del CUIT.
2. Pulsa **Editar** en la fila, cambia los datos y pulsa **Guardar cambios**.

**Dar de baja, reactivar o eliminar un contratista**

1. Pulsa **Editar** en el contratista.
2. Al pie del formulario, en **Más acciones**, están **Dar de baja** (o **Reactivar**, si ya está de baja) y **Eliminar**,
   lejos de **Guardar cambios**. Cada una pide confirmar; **Cancelar** o Escape cierran la confirmación sin cambiar nada.
3. **Dar de baja** ("¿Dar de baja ...? Dejará de ofrecerse al cargar datos nuevos; su historia se conserva."): el contratista deja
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
| CUIT sin 11 dígitos | El CUIT debe tener 11 dígitos. |
| Email inválido (se muestra mientras escribes) | Escribe un email válido, por ejemplo nombre@empresa.com.ar. |
| Teléfono con menos de 6 dígitos o con otros caracteres | Escribe un teléfono válido: al menos 6 números; también admite espacios y + - ( ). |
| Sitio web con espacios | El sitio web no puede tener espacios. |
| Otra persona guardó antes | Otra persona modificó este registro. Actualiza antes de guardar. |
| Respuesta vacía o de más de 2000 caracteres | El botón **Responder** queda desactivado; si la API la rechaza: "Escribe una respuesta de hasta 2000 caracteres." |

Un sitio web que empieza con otro esquema (no `http` ni `https`) se guarda pero no se muestra como enlace.

- **Eliminar** un registro que algo usa responde "No se puede eliminar porque está en uso. Puedes darlo de baja."
- Para una referencia nueva solo se ofrecen registros activos. Al editar, una referencia que ya estaba y se dio de baja se
  muestra con "(de baja)" y se puede guardar sin cambiarla. Si eliges uno dado de baja (por ejemplo, desde otra
  pestaña): "Elegiste un registro dado de baja. Reactívalo o elige otro."

## Preguntas abiertas

- Q4: si una OT puede necesitar más de un contratista. Hoy, uno por OT ([preguntas](../engineer-questions.md)).
- Q23: si un contratista ofrece una o más labores, para definir la relación entre contratistas y labores. Se responde
  en la nota amarilla del formulario.

## Notas técnicas

- Rutas: `GET/POST /contractors`, `PUT /contractors/{id}` (con `revision`); la nota: `GET /engineer-notes?question=contractor-labors`,
  `POST /engineer-notes`.
- Tabla: `contractors` (nombre único `lower(name)`). Migraciones `006_catalogs.sql`, `010_reference_alignment.sql`
  (sitio web).
- Código: `web/app/backoffice/catalogs.jsx`, `schema.mjs`; dominio `ContractorCatalog.cs`.
- Baja y borrado (round-polish S8): `PUT /<ruta>/{id}/active` con `{ active, revision }` y `DELETE /<ruta>/{id}?revision=n`
  para `contractors`; 409 "In use" si algo lo referencia. Pantalla: `record-actions.jsx` y `lifecycle.mjs`.
