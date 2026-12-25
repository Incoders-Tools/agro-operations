---
screen: ordenes-de-trabajo
title: Órdenes de trabajo
summary: Alta, búsqueda, edición, cierre e impresión de las órdenes de trabajo (OT), numeradas por firma comercial.
video:
reviewed: 2026-12-25
related: [impresion-ot, clientes, lotes, labores, etapas, contratistas, insumos, personal, campanas, cultivos]
---

# Órdenes de trabajo

## Para qué sirve

Una orden de trabajo (OT) le indica a un contratista qué labor hacer, en qué lotes, con qué insumos y en qué dosis. Desde
esta pantalla emites la OT, la buscas, la corriges mientras está emitida, la marcas como realizada o la cancelas, y
abres su versión imprimible para guardarla en PDF y enviarla al contratista.

## Conceptos

**Orden de trabajo (OT)**: una OT es para **una firma comercial** (y por lo tanto un cliente), **una labor**, **un
contratista** y **uno o más lotes** de uno o más campos de ese cliente. Los insumos son opcionales y se aplican a todos
los lotes de la OT.

| Campo | Significado y reglas |
| --- | --- |
| Lote | El primer campo de la hoja. Buscas el lote por código, nombre, campo o cliente, y al elegirlo se cargan sus datos (ver "Cómo se hace"). Cada lote elegido se suma a la lista de **Lotes** y la búsqueda queda libre para el siguiente. |
| Cliente | Sale del primer lote y no se edita. Desde ese lote, la búsqueda ofrece solo los lotes de ese cliente. Si quitas todos los lotes de una OT nueva, la búsqueda vuelve a ofrecer los lotes de todos los clientes. |
| Firma comercial | Nombre con el que se emite la OT. Si el cliente del lote tiene una sola firma, queda elegida; si tiene varias, eliges una. No cambia al editar. |
| Nº | Lo asigna el sistema al emitir: el próximo número de la firma. No se elige ni se cambia. |
| Fecha | Obligatoria. Por defecto, la fecha del día. |
| Labor | Obligatoria y única. La lista se agrupa por categoría (Aplicación, Labranza y preparación, etc.). |
| Etapa | Opcional. Momento del ciclo del cultivo (por ejemplo Presiembra). |
| Contratista | Obligatorio y único. |
| Lotes | Al menos un lote. Puedes sumar lotes de varios campos del mismo cliente; se agrupan por campo. **Quitar** saca un lote de la OT. |
| ha a trabajar | Por lote, obligatoria. Empieza con la superficie del lote en la campaña (Superficie por campaña) o, si no está cargada, con la superficie del lote. Puede ser menor o mayor. |
| Campaña | Opcional. El primer lote trae su campaña más reciente con cultivo cargado; puedes cambiarla. |
| Cultivo, Variedad o híbrido | Opcionales. Se completan solos con el cultivo del lote en esa campaña; puedes cambiarlos. |
| Insumos | Cero o más líneas: insumo y dosis por ha. La unidad viene del insumo; los litros se muestran como `L`. Una línea sin insumo ni dosis no se guarda; una con dosis necesita su insumo. |
| Total de un insumo | Dosis por ha × total de ha a trabajar de la OT, con hasta 4 decimales. |
| Observaciones | Opcional, hasta 2000 caracteres. |
| Ingeniero responsable | Obligatorio en una OT nueva. Se elige entre el personal activo con rol Ingeniero (ver Personal); la lista muestra título y matrícula. Una OT anterior con el nombre escrito a mano lo muestra como "Registrado como texto: …" y lo conserva hasta que elijas a una persona. |

**Estados** (se muestran como una etiqueta de color en el listado y en el detalle):

| Estado | Qué significa |
| --- | --- |
| Emitida | Recién emitida. Es el único estado que se puede editar, marcar realizada o cancelar. |
| Realizada | La labor se hizo. Ya no se puede editar. |
| Cancelada | Anulada con un motivo. Conserva su número y sigue en el listado; el PDF dice ANULADA. |
| Importada | Copia de una orden de la planilla de registros, con su número original. Su etiqueta dice **Importada, sin verificar** (una sola etiqueta): nadie la revisó todavía. No se puede editar, marcar realizada ni cancelar, y no cuenta como pendiente. |

**Numeración por firma**: cada firma comercial numera sus OT en forma consecutiva. Un número nunca se reutiliza ni se
saltea, aunque la OT se cancele. El próximo número de cada firma se ve y se ajusta en Clientes (firma comercial,
"Próximo Nº de orden"), por ejemplo para continuar la numeración de la planilla.

**Nombre del archivo PDF**: el sistema propone el mismo patrón que la planilla:
`<FIRMA>_ORDEN_<n>_<CAMPO>_(<LOTE>)_..._<ABREVIATURA>_<d-mmm>`, por ejemplo
`CLIENTE EJEMPLO_ORDEN_125_CAMPO NORTE_(Lote 3)_PULV-TE_10-nov`. La firma y el campo van en mayúsculas, se repite
campo y lote por cada lote, la labor usa su abreviatura (o su nombre si no tiene) y los caracteres que Windows no
acepta se reemplazan por `-`.

## Cómo se hace

**Emitir una OT**

1. Pulsa **Nueva orden**.
2. En **Lote**, escribe el código o el nombre del lote, de su campo o de su cliente. Muévete con las flechas y confirma
   con Enter. Al elegir el lote se cargan:
   - el **Cliente** y su **Firma comercial**, si el cliente tiene una sola;
   - el campo del lote, como título del grupo en **Lotes**;
   - la **Campaña** más reciente del lote que tenga cultivo cargado, con su **Cultivo** y su **Variedad o híbrido**;
   - las **ha a trabajar**: la superficie del lote en esa campaña o, si no está cargada, la superficie del lote.

   Si cambias la campaña, el cultivo o la variedad antes de que terminen de cargarse, se respetan tus valores. Un lote
   sin superficie cargada dice "Sin superficie".
3. Para sumar otro lote del mismo cliente, vuelve a buscar en **Lote**. Usa **Quitar** para sacar un lote.
4. Revisa la **Firma comercial**; si el cliente tiene varias, elige una. La ayuda debajo indica con qué número se
   emitirá.
5. Completa **Fecha**, **Labor**, **Etapa** (si corresponde) y **Contratista**.
6. Cambia lo que haga falta de los datos cargados: las **ha a trabajar** de cada lote si no es la superficie completa,
   y la **Campaña**, el **Cultivo** o la **Variedad**. Si cambias la campaña y la OT tiene un solo lote, el cultivo y
   la variedad pasan a los de ese lote en la nueva campaña.
7. En **Insumos**, elige el insumo de cada línea; el cursor pasa a **Dosis por ha**. Usa **Agregar insumo** para otra
   línea y **Quitar** para borrarla. Una línea sin insumo ni dosis no se guarda.
8. Completa **Observaciones** y elige el **Ingeniero responsable**. Si no hay ingenieros activos, el formulario lo
   avisa y ofrece **Ir a Personal** para cargarlos.
9. Pulsa **Emitir orden** (o Ctrl+Enter). Se abre el detalle con el número asignado.

**Cargar la OT con el teclado**

1. Al completar un campo, el cursor salta solo al siguiente campo vacío de la hoja, en orden de lectura: al elegir una
   opción de una lista, al elegir una fecha en el calendario y al pulsar Enter en un campo de texto o número.
2. Mientras escribes, el cursor no se mueve: la variedad, una dosis o las ha se escriben enteras y Enter las da por
   completas.
3. La hoja empieza en **Lote**. Al elegir un lote, el cursor pasa a la **Firma comercial** si falta elegirla, y si no,
   al siguiente campo vacío.
4. Al elegir el insumo de una línea, el cursor va a su **Dosis por ha**.
5. Cuando no queda nada vacío, el cursor va a **Emitir orden** (o **Guardar cambios**). Enter ya no emite la orden
   desde un campo: para emitirla pulsa el botón o Ctrl+Enter.

**Buscar una OT**

1. En el listado, escribe en **Buscar** un número de orden, o parte del nombre de una firma, campo, lote o código de
   lote. La búsqueda se aplica al dejar de escribir.
2. Acota con **Firma** y **Estado** si hace falta. En **Estado**, **Importadas** muestra solo las órdenes que vienen de
   la planilla.
3. El listado muestra las 100 órdenes más recientes que coinciden y, debajo, "Mostrando N de TOTAL". Pulsa **Cargar
   más** para sumar las 100 siguientes; el botón desaparece cuando ya están todas. Al cambiar la búsqueda o un filtro,
   el listado vuelve a empezar por las más recientes.
4. Pulsa el número de la OT para abrir su detalle.

**Ordenar el listado**

1. Pulsa el encabezado de una columna (**Nº**, **Fecha**, **Firma**, **Labor**, **Campos** o **Estado**) para ordenar
   por ella. Número y fecha empiezan de mayor a menor (la más nueva primero); los textos, de la A a la Z. Pulsa otra
   vez el mismo encabezado para invertir el orden. Una flecha marca la columna ordenada.
2. El orden vale para todo el listado filtrado, no solo para lo que ves: **Cargar más** sigue en el mismo orden y al
   cambiar el orden el listado vuelve a empezar desde el principio. Sin elegir nada, el listado va de la más nueva a
   la más antigua.
3. Con **Vista** puedes ver las órdenes como **Lista** (tabla) o como **Tarjetas**. En tarjetas no hay encabezados:
   ordena con **Ordenar por**, que ofrece las mismas columnas en los dos sentidos. Cada tarjeta muestra los nombres
   de los datos en una columna y los valores, también el estado, alineados en la otra; un nombre largo pasa a la línea
   siguiente entre palabras o después de un guion bajo, nunca en medio de una palabra. Tu elección de vista se guarda
   para tu usuario.

**Editar una OT emitida**

1. Abre el detalle y pulsa **Editar**.
2. Cambia lo necesario. La firma y el número no cambian. **Lote** ofrece solo los lotes del cliente de la OT; al sumar
   un lote, la campaña, el cultivo y la variedad guardados no cambian. Si la OT tenía el responsable escrito a mano, elige a la
   persona de la lista; si el responsable ya no es un ingeniero activo, elige otro.
3. Pulsa **Guardar cambios**.

El detalle muestra al **Ingeniero responsable** con su nombre, título y matrícula.

**Marcar una OT como realizada**

1. Abre el detalle y pulsa **Marcar realizada**.
2. Confirma con **Confirmar realizada**. Desde ese momento no se puede editar.

**Cancelar una OT**

1. Abre el detalle y pulsa **Cancelar orden**.
2. Escribe el **Motivo de la cancelación** (obligatorio).
3. Pulsa **Confirmar cancelación**. La OT conserva su número y queda en el listado como Cancelada.

**Imprimir o guardar en PDF**

1. Pulsa **PDF** en el listado (o **Imprimir / PDF** en el detalle). Se abre en otra pestaña.
2. Sigue los pasos de la ayuda "Impresión de la OT".

## Reglas y validaciones

Avisos que no impiden guardar (la OT se guarda igual):

- "⚠ Supera la superficie del lote (N ha)." cuando las ha a trabajar son más que la superficie del lote.
- "⚠ La dosis está por debajo de la mínima del insumo (…)" o "… por encima de la máxima …" cuando la dosis sale del
  rango de referencia del insumo. La dosis nunca se cambia sola.

Al pulsar **Emitir orden** o **Guardar cambios**, cada campo con un problema muestra su mensaje debajo, el formulario
resume cuántos hay que revisar y el cursor va al primero. El mensaje se borra al corregir el campo.

| Situación | Mensaje |
| --- | --- |
| Sin cliente, firma, labor o contratista | Elige un cliente. / Elige una firma comercial. / Elige una labor. / Elige un contratista. |
| Sin ingeniero responsable en una OT nueva | Elige un ingeniero responsable. |
| Una línea con dosis y sin insumo | Elige un insumo. |
| ha a trabajar vacías, en cero o negativas | Indica las ha a trabajar. / Las ha a trabajar deben ser mayores que 0. |
| Dosis en cero o negativa | La dosis debe ser mayor que 0. |
| Dosis o ha a trabajar con más de 4 decimales | La dosis admite hasta 4 decimales. / Las ha a trabajar admiten hasta 4 decimales. |
| Ningún lote elegido | Selecciona al menos un lote. |
| Fecha vacía | Indica la fecha de la orden. |
| ha a trabajar en cero, negativas o con más de 4 decimales | Las ha a trabajar deben ser mayores que cero y tener hasta 4 decimales. |
| Dosis en cero, negativa o con más de 4 decimales | La dosis debe ser mayor que cero y tener hasta 4 decimales. |
| Total de un insumo fuera de rango | El total de cada insumo debe ser mayor que cero y tener hasta 4 decimales. |
| El mismo lote dos veces | Cada lote puede aparecer una sola vez. |
| Un lote de otro cliente | Todos los lotes deben ser de campos del cliente de la firma. |
| Editar, cerrar o cancelar una OT realizada, cancelada o importada | Esta orden ya no se puede editar. |
| Cancelar sin motivo | Indica el motivo de la cancelación. |
| Dos emisiones simultáneas chocan por el número | Otra orden tomó ese número. Actualiza e intenta de nuevo. |
| Otra persona guardó la OT antes que tú | Otra persona modificó este registro. Actualiza antes de guardar. |
| Un registro elegido ya no existe | El registro relacionado ya no existe. Actualiza los listados. |
| El responsable elegido ya no está activo o no es ingeniero | El ingeniero responsable debe ser una persona activa con rol Ingeniero. Revisa Personal. |

Si faltan datos base, el formulario lo indica: "Primero crea clientes, labores y contratistas." o "Este cliente aún no
tiene firmas comerciales. Créala en Clientes."

## Preguntas abiertas

Pendientes con los ingenieros ([preguntas](../engineer-questions.md)); el sistema sigue el caso más frecuente mientras
tanto:

- Q2: productos o dosis distintos entre lotes de una misma OT. Hoy los insumos aplican a todos los lotes.
- Q3: OT con dos labores, fechas o etapas. Hoy una labor, una fecha y una etapa por OT.
- Q4: más de un contratista por OT. Hoy uno.
- Q5: pulverizaciones sin productos. Hoy los insumos son opcionales en toda labor.
- Q6: confirmar la numeración por firma y la continuidad con la planilla.
- Q7: firma escaneada del ingeniero en el PDF.
- Q8: imagen del mapa con la zona a tratar.
- Q9: teléfonos de contacto del pie del PDF.
- Q10: advertencias por evento genético del cultivo.
- Q11: relación entre la OT y la receta agronómica digital.
- Q12: qué superficie proponer cuando la de la campaña y la del lote difieren. Hoy se propone la de la campaña del
  lote, y puedes cambiarla.

## Notas técnicas

- La búsqueda de **Lote** carga una vez `GET /plots` (todos los lotes) y `GET /plot-campaign-areas`, y filtra en el
  navegador con los clientes y campos ya cargados. Al elegir el primer lote lee `GET /plot-crops?plotId=<id>`. La OT
  sigue enviando solo la firma y los lotes: el cliente y el campo salen de ellos.
- El selector de responsable carga `GET /staff?role=ingeniero&active=true`; el detalle lee `GET /staff/{id}` para
  mostrar título y matrícula aunque la persona ya no esté activa. La OT envía `responsibleStaffId`.
- El listado pide páginas: `GET /work-orders?limit=100&offset=<n>` con los filtros; la respuesta es la página (de la más
  nueva a la más antigua) y la cabecera `X-Total-Count` trae el total filtrado. `limit` va de 1 a 500 (por defecto 100);
  fuera de rango responde "El tamaño de página debe estar entre 1 y 500." y un `offset` negativo "La posición de la
  página no puede ser negativa.". `plotId` filtra las órdenes que incluyen un lote (lo usan Cuaderno de campo y Buscar
  lote). `status=importada` lista las órdenes importadas de la planilla `Registros`.
- El orden viaja como `sort` (`number`, `date`, `firm`, `labor`, `field` o `status`; la API acepta también `client`,
  `stage`, `contractor`, `plot` y `area`) y `dir` (`asc` o `desc`); el orden por defecto (fecha descendente) no los
  envía. Un valor desconocido responde 400 "Invalid sort".
- Rutas (API local, prefijo `/api/v1`): `GET /work-orders?firmId=&status=&q=&plotId=&sort=&dir=&limit=&offset=`, `GET /work-orders/{id}`,
  `GET /work-orders/{id}/document`, `POST /work-orders`, `PUT /work-orders/{id}` (con `revision`),
  `POST /work-orders/{id}/complete`, `POST /work-orders/{id}/cancel` (con `revision` y `reason`).
- `q` busca por número exacto cuando es un entero; si no, por texto contenido (sin distinguir mayúsculas) en firma,
  campo, lote o código de lote. Un `status` desconocido se rechaza.
- El número sale de `commercial_firms.next_work_order_number` dentro de la misma transacción del alta: sin huecos y
  seguro ante altas simultáneas.
- Tablas: `work_orders`, `work_order_plots` (guarda la superficie del lote al emitir y las ha a trabajar),
  `work_order_lines` (guarda la unidad del insumo al emitir y el total). Migraciones `008_work_orders.sql`,
  `009_ot_across_fields.sql` (la OT deja de tener un campo propio) y `013_staff.sql` (`responsible_staff_id`; con un
  responsable, `responsible_engineer` guarda la copia de su nombre; sin él, el texto libre de las OT anteriores).
- El total de cada línea se redondea a 4 decimales, la mitad hacia arriba, igual en la vista previa y en la API.
- Las escrituras requieren la cabecera `X-Agro-CSRF`; un `PUT` con revisión vieja responde 409.
- Código de la pantalla: `web/app/backoffice/orders.jsx` y `work-orders.mjs`; dominio en
  `src/AgroOperations.Api/Domain/WorkOrderService.cs`.
