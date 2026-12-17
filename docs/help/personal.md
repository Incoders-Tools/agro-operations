---
screen: personal
title: Personal
summary: Personal de la empresa (ingenieros, administrativos y otros); los ingenieros activos son los responsables elegibles en las OT.
video:
reviewed: 2026-12-17
related: [ordenes-de-trabajo, impresion-ot, acceso-local, usuarios]
---

# Personal

## Para qué sirve

Registra a las personas de la empresa que intervienen en el trabajo. Su uso principal es la orden de trabajo: el
**Ingeniero responsable** de una OT se elige de esta lista, y la OT impresa muestra su nombre, título, matrícula y
teléfono. Hoy los únicos usuarios del sistema son ingenieros, pero en el futuro otra persona podrá cargar datos.

Una persona del personal **no es una cuenta de acceso**: no inicia sesión. Las cuentas se crean en **Administración ›
Usuarios**, y cada cuenta puede vincularse con su persona del personal (ver Usuarios).

## Conceptos

| Campo | Significado y reglas |
| --- | --- |
| Nombre completo | Obligatorio y único, sin distinguir mayúsculas; hasta 200 caracteres. Nombre y apellido como deben salir en la OT. |
| Título | Opcional, hasta 100 caracteres. Título profesional; al escribir se sugiere "Ingeniero agrónomo". |
| Rol | Obligatorio: Ingeniero, Administrativo u Otro. |
| Matrícula | Opcional, hasta 50 caracteres. Número de matrícula profesional; sale en la OT impresa. |
| Email | Opcional. Un texto, un único `@` y un dominio con al menos un punto que termina en dos o más letras, sin espacios (por ejemplo `nombre@empresa.com.ar`). |
| Teléfono | Opcional. Solo números, espacios y + - ( ), con al menos 6 dígitos; otros caracteres no se escriben. Sale en la OT impresa como contacto. |
| De baja | Una persona nueva queda activa. A quien deja la empresa se le da **Dar de baja** (en **Más acciones** del formulario): deja de aparecer para elegir y su historia se conserva. **Reactivar** la vuelve a ofrecer. |
| Notas | Opcional. |

**Quién aparece como responsable de una OT**: solo el personal **activo** con rol **Ingeniero**. Dar de baja a una
persona no cambia las OT ya emitidas con ella como responsable.

**Qué guarda la OT**: el responsable elegido y una copia de su nombre al guardar la OT. La OT impresa muestra el
título, la matrícula y el teléfono actuales de esa persona.

**OT anteriores**: las OT emitidas antes de este catálogo conservan el nombre del responsable escrito a mano. Al editar
una de ellas, elige al responsable de la lista.

## Cómo se hace

**Abrir la pantalla**

1. En el menú lateral, abre el grupo **Administración** y elige **Personal** (con el menú contraído, pulsa el ícono de
   Administración).

**Buscar a una persona**

1. Escribe en **Buscar** parte del nombre, el título, la matrícula o el email.
2. Acota con **Rol** si hace falta. Las personas dadas de baja no se listan; marca **Mostrar dados de baja** para verlas
   con la etiqueta **De baja**. La casilla vale para esta sesión del navegador.

**Dar de alta a una persona**

1. Completa el formulario "Nueva persona": nombre completo, título, rol, matrícula y datos de contacto.
2. Pulsa **Crear persona**. Si el rol es Ingeniero, ya aparece en el selector **Ingeniero responsable** de las OT.

**Dar de baja, reactivar o eliminar a una persona**

1. Pulsa **Editar** en la persona.
2. Al pie del formulario, en **Más acciones**, pulsa **Dar de baja** y confirma con **Dar de baja** ("¿Dar de baja ...?
   Dejará de ofrecerse al cargar datos nuevos; su historia se conserva."). Deja de aparecer en el selector de las OT;
   sus OT no cambian. Una persona dada de baja muestra **Reactivar** en el mismo lugar.
3. **Eliminar** borra a la persona para siempre, después de confirmar ("¿Eliminar ...? Esta acción no se puede
   deshacer."). Solo funciona si ninguna OT ni cuenta la nombra; si no, el aviso dice "No se puede eliminar porque está
   en uso. Puedes darlo de baja." **Cancelar** o Escape cierran la confirmación sin cambiar nada.

**Corregir datos que salen en la OT**

1. Edita la persona y corrige título, matrícula o teléfono.
2. Vuelve a abrir la impresión de la OT para ver los datos actualizados.

## Reglas y validaciones

Los mensajes de un campo aparecen debajo de él al guardar, y un resumen arriba del formulario. Mientras escribes un
email, el formulario avisa si el formato no es válido; el aviso se va cuando el email queda bien. Si al guardar aparece
"Revisa el campo marcado antes de guardar." (o "Revisa los N campos marcados..."), el aviso se ve debajo de la barra del
formulario y puedes cerrarlo con la × ("Cerrar aviso"): se borran el aviso y los mensajes de los campos, y lo que escribiste queda como estaba.

| Situación | Mensaje |
| --- | --- |
| Nombre completo vacío | Indica el nombre completo. |
| Nombre ya usado por otra persona | Ya existe un registro con ese nombre. |
| Texto más largo que el máximo | El nombre completo no puede superar los 200 caracteres. (El título, 100; la matrícula, 50.) |
| Una OT con un responsable inactivo o que no es ingeniero | El ingeniero responsable debe ser una persona activa con rol Ingeniero. Revisa Personal. |
| Email inválido (se muestra mientras escribes) | Escribe un email válido, por ejemplo nombre@empresa.com.ar. |
| Teléfono con menos de 6 dígitos o con otros caracteres | Escribe un teléfono válido: al menos 6 números; también admite espacios y + - ( ). |
| Rol inválido | Elige el rol: Ingeniero, Administrativo u Otro. |
| Otra persona guardó antes | Otra persona modificó este registro. Actualiza antes de guardar. |
| Eliminar a alguien que una OT o una cuenta nombra | No se puede eliminar porque está en uso. Puedes darlo de baja. |
| Elegir en una OT a una persona dada de baja (por ejemplo, desde otra pestaña) | Elegiste un registro dado de baja. Reactívalo o elige otro. |

- Los nombres reales del personal se cargan solo en la base de datos privada local; nunca en el repositorio, en
  pruebas ni en ejemplos.

## Preguntas abiertas

- Q7: qué ingenieros firman la OT y si se guarda la firma escaneada de cada uno ([preguntas](../engineer-questions.md)).
- Q9: si los teléfonos del pie de la OT son los de la empresa o los del ingeniero de cada OT.

## Notas técnicas

- Entidad agregada en esta ronda (decisión L2 de `odd/tasks/staff-help-polish.md`), migración `013_staff.sql`: tabla
  `staff` (`full_name` único sin distinguir mayúsculas, `title`, `role`, `license_number`, `email`, `phone`, `active`,
  `notes`, `revision`); no se precarga. Desde la ronda round-polish (S8) se borra solo si ninguna OT ni cuenta la
  referencia; si no, se da de baja (`active`).
- Rutas: `GET /staff?role=&active=` (filtros opcionales; un rol desconocido se rechaza), `GET /staff/{id}`,
  `POST /staff` (sin `active`, queda activo), `PUT /staff/{id}` con `revision` (reenvía el `active` guardado),
  `PUT /staff/{id}/active` con `{ active, revision }` (Dar de baja / Reactivar) y `DELETE /staff/{id}?revision=n`
  (409 "In use" si está en uso). Escrituras con `X-Agro-CSRF`.
- OT: `work_orders.responsible_staff_id` referencia al personal; `responsible_engineer` guarda el texto libre de las OT
  anteriores o la copia del nombre del responsable. La API exige que el responsable sea un ingeniero activo
  ("Responsible must be an active engineer") y bloquea sus datos hasta confirmar la OT.
- Dominio: `src/AgroOperations.Api/Domain/StaffCatalog.cs`. Pantalla: `web/app/backoffice/staff.jsx` y `staff.mjs`; campos en la
  entidad `staff` de `schema.mjs`.
- Las cuentas de acceso siguen separadas del personal: ver Usuarios y `docs/identity-contract.md`.
