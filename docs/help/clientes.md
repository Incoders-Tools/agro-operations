---
screen: clientes
title: Clientes
summary: Clientes con sus firmas comerciales, campos y proveedores; punto de entrada a los lotes de cada campo.
video:
reviewed: 2026-12-17
related: [lotes, ordenes-de-trabajo, proveedores, comparacion-de-presupuestos, procedencia]
---

# Clientes

## Para qué sirve

Administra los clientes y todo lo que cuelga de ellos: sus firmas comerciales, sus campos y, dentro de cada campo, sus
lotes. Desde la ficha de un cliente también ves y vinculas sus proveedores y sus comparaciones de presupuestos.

La navegación es en niveles: **Clientes → cliente → campo → lote**. La línea de ubicación arriba de los listados
muestra dónde estás y permite volver a cualquier nivel.

## Conceptos

**Cliente**: la persona o empresa para la que se trabaja, como la conocen los ingenieros.

| Campo | Significado y reglas |
| --- | --- |
| Nombre | Obligatorio. |
| CUIT | Opcional. 11 dígitos, con o sin guiones; se guarda solo con los dígitos. |
| Productores | Opcional. Una o más personas productoras del cliente, como etiquetas (chips). Se guardan una por línea; en el listado y en los datos del cliente se leen separadas por coma. |
| Email | Opcional. Un texto, un único `@` y un dominio con al menos un punto que termina en dos o más letras, sin espacios (por ejemplo `nombre@empresa.com.ar`). |
| Celular | Opcional. Solo números, espacios y + - ( ), con al menos 6 dígitos; otros caracteres no se escriben. |
| Dirección | Opcional. |

**Firma comercial**: el nombre con el que se emiten las OT del cliente. Un cliente puede tener varias. Al crear un
cliente se crea su firma con el mismo nombre, salvo que ya exista una firma con ese nombre: en ese caso el cliente se
crea sin firma y la agregas con otro nombre.

| Campo | Significado y reglas |
| --- | --- |
| Nombre | Obligatorio y único entre todas las firmas, sin distinguir mayúsculas. |
| CUIT | Opcional, mismas reglas que el cliente. |
| Próximo Nº de orden | Solo al editar. Número con el que se emitirá la próxima OT de la firma. Debe ser mayor que la última OT emitida; vacío mantiene el actual. |

**Campo**: un establecimiento del cliente. Tiene muchos lotes.

| Campo | Significado y reglas |
| --- | --- |
| Nombre | Obligatorio. |
| Tenencia | Opcional: Propio, Alquiler fijo o Alquiler a porcentaje. |
| Localidad | Opcional. |
| Mover a otro cliente | Solo al editar. Úsalo solo si el campo cambió de productor. |

## Cómo se hace

**Crear un cliente**

1. En el nivel Clientes, completa el formulario "Nuevo cliente".
2. Pulsa **Crear cliente**. Se crea también su firma comercial con el mismo nombre.

**Cargar los productores**

1. En **Productores**, escribe un nombre y pulsa **Enter** o una coma: el nombre queda como etiqueta.
2. Para cargar varios de una vez, pega una lista separada por comas o por líneas.
3. Para quitar uno, pulsa la × de su etiqueta ("Quitar" y el nombre); con el campo vacío, la tecla Retroceso quita el
   último. Un nombre repetido (sin distinguir mayúsculas ni espacios) no se agrega dos veces.
4. Guarda el cliente.

**Responder la pregunta para los ingenieros**

Debajo de Productores hay una nota amarilla, "Pregunta para los ingenieros", con una pregunta abierta (Q25: si los productores son eventuales o conviene darlos de alta con su propio catálogo) y las respuestas ya
cargadas, cada una con las iniciales y el nombre de quien respondió y la fecha (dd/mm/aaaa).

1. Escribe tu respuesta en **Tu respuesta** (hasta 2000 caracteres).
2. Pulsa **Responder**. La respuesta queda guardada en la app y se agrega al final de la nota; no se edita ni se borra.
3. **Ocultar nota** la pliega y **Ver nota (N respuestas)** la vuelve a abrir. Este navegador recuerda tu elección
   para esa pregunta.

**Buscar y abrir un cliente**

1. Escribe en **Buscar** parte del nombre o del CUIT.
2. Pulsa **Ver campos y lotes** en la fila del cliente.

**Agregar o editar una firma comercial**

1. Abre el cliente.
2. Pulsa **Nueva firma**, o **Editar** en una firma existente.
3. Para continuar la numeración de la planilla, edita la firma y completa **Próximo Nº de orden**.
4. Guarda.

**Crear un campo**

1. Abre el cliente y pulsa **Nuevo campo**.
2. Completa nombre, tenencia y localidad, y pulsa **Crear campo**.
3. Pulsa **Ver lotes** en el campo para cargar sus lotes (ver la ayuda de Lotes).

**Mover un campo a otro cliente**

1. Abre el cliente, pulsa **Editar** en el campo.
2. Elige el nuevo cliente en **Mover a otro cliente** y guarda.
3. La pantalla abre el nuevo cliente y avisa "Se movió el campo a …". Las OT ya emitidas no cambian.

**Vincular un proveedor al cliente**

1. Abre el cliente y busca la sección **Proveedores del cliente**.
2. Elige el proveedor en **Agregar proveedor** y pulsa **Vincular**. **Quitar** deshace el vínculo.

**Ver las comparaciones de presupuestos del cliente**

1. Abre el cliente; la sección **Presupuestos** muestra las 5 más recientes.
2. Pulsa una para abrirla, o **Ver comparaciones del cliente** para el listado completo.

**Dar de baja, reactivar o eliminar un cliente, una firma o un campo**

1. Pulsa **Editar** en el cliente, la firma o el campo (en la ficha, **Editar** junto a los datos).
2. Al pie del formulario, en **Más acciones**, están **Dar de baja** (o **Reactivar**, si ya está de baja) y **Eliminar**,
   lejos de **Guardar cambios**. Cada una pide confirmar; **Cancelar** o Escape cierran la confirmación sin cambiar nada.
3. **Dar de baja** ("¿Dar de baja ...? Dejará de ofrecerse al cargar datos nuevos; su historia se conserva."): el cliente, la firma o el campo deja
   de ofrecerse para elegir en datos nuevos y todo lo que ya lo usa se conserva. En el listado se oculta: marca **Mostrar dados de baja**, arriba del listado, para verlo con la etiqueta **De baja** (la casilla vale solo para esta sesión del navegador). **Reactivar** lo vuelve a ofrecer.
4. **Eliminar** ("¿Eliminar ...? Esta acción no se puede deshacer.") lo borra para siempre y solo funciona si nada lo usa.

## Reglas y validaciones

Si al guardar aparece "Revisa el campo marcado antes de guardar." (o "Revisa los N campos marcados..."), el aviso se ve
debajo de la barra del formulario y puedes cerrarlo con la × ("Cerrar aviso"): se borran el aviso y los mensajes de los campos, y lo que escribiste queda como
estaba.

| Situación | Mensaje |
| --- | --- |
| Nombre vacío | Indica el nombre. |
| CUIT sin 11 dígitos | El CUIT debe tener 11 dígitos. |
| Email inválido (se muestra mientras escribes) | Escribe un email válido, por ejemplo nombre@empresa.com.ar. |
| Celular con menos de 6 dígitos o con otros caracteres | Escribe un teléfono válido: al menos 6 números; también admite espacios y + - ( ). |
| Nombre de firma ya usado | Ya existe un registro con ese nombre. |
| Cliente nuevo cuyo nombre ya es una firma | Se crea sin firma y se avisa: "Ya existe una firma con ese nombre; agrega una firma comercial para este cliente." |
| Próximo Nº menor o igual que la última OT | El próximo número debe ser mayor que N. |
| Proveedor ya vinculado | Ese proveedor ya está vinculado a este cliente. |
| Otra persona guardó antes | Otra persona modificó este registro. Actualiza antes de guardar. |
| Respuesta vacía o de más de 2000 caracteres | El botón **Responder** queda desactivado; si la API la rechaza: "Escribe una respuesta de hasta 2000 caracteres." |

- Nada se borra desde esta pantalla: un cliente, campo o lote con registros asociados no se elimina como efecto
  secundario de otra acción.
- Mover un campo no cambia las OT ya emitidas: conservan su firma y sus lotes.

- **Eliminar** un registro que algo usa responde "No se puede eliminar porque está en uso. Puedes darlo de baja."
- Para una referencia nueva solo se ofrecen registros activos. Al editar, una referencia que ya estaba y se dio de baja se
  muestra con "(de baja)" y se puede guardar sin cambiarla. Si eliges uno dado de baja (por ejemplo, desde otra
  pestaña): "Elegiste un registro dado de baja. Reactívalo o elige otro."
- Cada cliente nace con una firma comercial, así que un cliente está en uso mientras tenga firmas: el aviso agrega
  "Primero elimina sus firmas comerciales o dalo de baja." Una firma sin órdenes se puede eliminar; después, el cliente.
- Al eliminar el cliente, el campo o el lote que tienes abierto, la pantalla vuelve al nivel de arriba.

## Preguntas abiertas

- Q1: dos firmas de la planilla que no coinciden con ningún cliente ([preguntas](../engineer-questions.md)).
- Q14: stock de productos de cada cliente.
- Q15: si la tenencia del campo afecta algún documento o informe.
- Q25: si los productores de un cliente son eventuales o conviene darlos de alta en el sistema con su propio
  catálogo. Se responde en la nota amarilla del formulario del cliente.

## Notas técnicas

- Rutas: `GET/POST /clients`, `GET/PUT /clients/{id}`; `GET /commercial-firms?clientId=`, `POST /commercial-firms`,
  `PUT /commercial-firms/{id}`; `GET /fields?clientId=`, `POST /fields`, `GET/PUT /fields/{id}` (un `clientId` en el
  `PUT` mueve el campo; omitido, lo mantiene); `GET/POST /client-providers`, `DELETE /client-providers/{id}`.
- `PUT` reemplaza todo: un atributo opcional omitido queda vacío. Excepción: `nextWorkOrderNumber` omitido mantiene el
  número guardado.
- Tablas: `clients`, `commercial_firms`, `fields`, `client_providers`. Migraciones `001_operations.sql`,
  `007_attributes.sql`, `009_ot_across_fields.sql` (firma por defecto para cada cliente), `010_reference_alignment.sql`
  (mover campos y lotes), `011_providers_and_quotes.sql`.
- Clientes, campos y lotes de la planilla se cargan con `tools/import-workbook.ps1` (ver Procedencia).
- Código: `web/app/backoffice/clients.jsx`, `schema.mjs`; dominio `OperationsService.cs`, `CommercialFirmCatalog.cs`.
- Baja y borrado (round-polish S8): `PUT /<ruta>/{id}/active` con `{ active, revision }` y `DELETE /<ruta>/{id}?revision=n`
  para `clients`, `commercial-firms`, `fields`; 409 "In use" si algo lo referencia. Pantalla: `record-actions.jsx` y `lifecycle.mjs`.
