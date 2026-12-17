# Índice de la ayuda

Una ayuda por pantalla del backoffice. Formato, carga en la interfaz y regla de revisión: [README](README.md).

**Controles comunes** (revisado 2026-12-17). En las pantallas con un formulario de alta al costado (catálogos,
Clientes, Proveedores, Personal, Usuarios, Análisis de suelo y Planificación), el formulario está **fijado**, **abierto**
u **oculto**:

- **Fijado** (así empieza): siempre a la vista; su barra solo muestra **Desfijar formulario**. Guardar o descartar no lo
  cierra: vuelve a un registro nuevo. Para ocultarlo, primero se desfija.
- **Abierto**: al desfijarlo, o al abrirlo desde oculto. Su barra muestra **Fijar formulario** y **Ocultar formulario**;
  se cierra solo después de guardar o descartar.
- **Oculto**: el listado ocupa todo el ancho. **Nuevo ...**, en el encabezado del listado, o **Editar** en una fila lo
  abren.

La última elección (fijado u oculto) se guarda para tu usuario en cada pantalla. Al pulsar **Nuevo ...**, **Editar** o
**Descartar**, y después de crear un registro, el cursor queda en el primer campo del formulario. Si al guardar falta
algo, el aviso aparece debajo de la barra del formulario, alineado con los campos, y se cierra con la × (**Cerrar
aviso**). Mientras se cargan datos, el aviso **Cargando…** se muestra en el centro de la pantalla y nada se puede tocar
hasta que termina. Cada listado tiene el selector **Vista**: **Lista** o **Tarjetas**, todas del mismo tamaño; también
se guarda para tu usuario. Las elecciones se aplican al instante y te siguen en cualquier navegador.

**Dar de baja, reactivar y eliminar** (revisado 2026-12-17). Al editar un registro, el pie del formulario muestra
**Más acciones**, lejos de **Guardar cambios**. Clientes, firmas, campos, lotes, insumos, contratistas, labores, etapas,
cultivos, campañas, proveedores, contactos, recetas y personal tienen **Dar de baja** (o **Reactivar**) y **Eliminar**;
los análisis, cultivos por campaña, superficies, líneas de receta, comparaciones y presupuestos, solo **Eliminar**.
Cada acción pide confirmar y Escape la cancela. Un registro dado de baja conserva su historia, no se ofrece al cargar
datos nuevos y se oculta de su listado; **Mostrar dados de baja**, arriba del listado, lo muestra con la etiqueta
**De baja** durante esta sesión del navegador. **Eliminar** no se deshace y solo funciona si nada usa el registro.
Las órdenes de trabajo no se eliminan: se cancelan.

| Clave | Título | Resumen |
| --- | --- | --- |
| [ordenes-de-trabajo](ordenes-de-trabajo.md) | Órdenes de trabajo | Alta, búsqueda, edición, cierre e impresión de las órdenes de trabajo (OT), numeradas por firma comercial. |
| [impresion-ot](impresion-ot.md) | Impresión de la OT | Hoja imprimible de una orden de trabajo para guardarla como PDF y enviarla al contratista. |
| [buscar-lote](buscar-lote.md) | Buscar lote | Encuentra cualquier lote por código, nombre, campo o cliente y mira sus cultivos, análisis de suelo y órdenes recientes, también desde el celular. |
| [cuaderno-de-campo](cuaderno-de-campo.md) | Cuaderno de campo | El estado actual y el historial de cada lote (órdenes, cultivos, análisis de suelo y rotaciones importadas), pensado para consultarlo desde el celular en el campo. |
| [tablero](tablero.md) | Tablero | Gráficos de un lote que comparan dos campañas o dos rangos de fechas: insumos, labores, rendimientos y promedios; parte de los datos son de ejemplo. |
| [clientes](clientes.md) | Clientes | Clientes con sus firmas comerciales, campos y proveedores; punto de entrada a los lotes de cada campo. |
| [lotes](lotes.md) | Lotes | Lotes de cada campo con su código y superficie, su historial de cultivos y rendimientos por campaña. |
| [analisis-de-suelo](analisis-de-suelo.md) | Análisis de suelo | Análisis de suelo de todos los lotes, con filtros por cliente, campo, lote y campaña, sus resultados y el historial de cada parámetro. |
| [analisis-de-semillas](analisis-de-semillas.md) | Análisis de semillas | Calidad de semilla por cliente, cultivo y variedad, con una calculadora de densidad de siembra. |
| [contratistas](contratistas.md) | Contratistas | Catálogo de quienes realizan las labores de las órdenes de trabajo, con sus datos de contacto. |
| [proveedores](proveedores.md) | Proveedores | Proveedores de insumos y de servicios, con sus contactos, los clientes que les compran y sus precios de referencia. |
| [comparacion-de-presupuestos](comparacion-de-presupuestos.md) | Comparación de presupuestos | Compara presupuestos de varios proveedores para un cliente, producto por producto, y registra cuál conviene y por qué. |
| [insumos](insumos.md) | Insumos | Catálogo de productos que se aplican en las labores, con categoría, formulación, orden de mezcla y rango de dosis. |
| [labores](labores.md) | Labores | Catálogo de lo que se hace en un lote, agrupado por categoría, con su abreviatura para las órdenes de trabajo. |
| [etapas](etapas.md) | Etapas | Momentos del ciclo del cultivo en que ocurre una labor, ordenados por su número de orden. |
| [cultivos](cultivos.md) | Cultivos | Catálogo de cultivos usado en el historial de los lotes, en las órdenes de trabajo y en los análisis de semillas. |
| [campanas](campanas.md) | Campañas | Catálogo de campañas agrícolas que ordena el historial de lotes, análisis, superficies y órdenes de trabajo. |
| [personal](personal.md) | Personal | Personal de la empresa (ingenieros, administrativos y otros); los ingenieros activos son los responsables elegibles en las OT. |
| [usuarios](usuarios.md) | Usuarios | Cuentas personales para ingresar al backoffice; el administrador las crea, les asigna un rol y restablece contraseñas. |
| [superficie-por-campana](superficie-por-campana.md) | Superficie por campaña | Superficie de un lote en una campaña determinada, cuando difiere de la superficie de referencia del lote. |
| [recetas](recetas.md) | Recetas | Planes internos de tratamiento por lote y campaña con sus líneas de producto; no son prescripciones oficiales. |
| [procedencia](procedencia.md) | Procedencia | Registro de solo lectura del origen de cada dato importado de la planilla y de si ya fue verificado. |
| [ingresar](ingresar.md) | Ingresar | Cómo ingresar con tu email y tu contraseña, cambiar la contraseña temporal y qué hacer si la olvidaste. |
| [acceso-local](acceso-local.md) | Acceso local y administración | Ingreso con cuenta personal o con el administrador local, contraseña temporal, sistema local, importación y respaldos. |
