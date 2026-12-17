---
screen: tablero
title: Tablero
summary: Gráficos de un lote que comparan dos campañas o dos rangos de fechas: insumos, labores, rendimientos y promedios; parte de los datos son de ejemplo.
video:
reviewed: 2026-12-17
related: [cuaderno-de-campo, buscar-lote, lotes, ordenes-de-trabajo, campanas]
---

# Tablero

## Para qué sirve

Muestra de forma visual qué pasó en un lote y lo compara entre dos períodos: los insumos y las cantidades usadas, la
cantidad de labores, los rendimientos por campaña y cultivo, y el rendimiento promedio de grano y de biomasa de forraje.

Es un **tablero de demostración**: el aviso amarillo de arriba lo recuerda. Combina datos reales de las órdenes de trabajo
con valores de ejemplo donde todavía no hay registros, para mostrar qué análisis se pueden hacer.

## Conceptos

| Elemento | Qué muestra |
| --- | --- |
| Lote | Obligatorio para ver los gráficos. Se elige en **Buscar lote**: cada opción muestra lote · campo · cliente; escribe parte de cualquiera de los tres. |
| Período A y Período B | Cada uno es una **Campaña** o un rango de **Fechas** (Desde y Hasta), elegido con los botones Campaña y Fechas del encabezado de su tarjeta. El encabezado muestra el color del período (A verde azulado, B ocre), su nombre y un resumen, por ejemplo "2022-23 · 1 orden". Todo se compara A frente a B. |
| Indicadores | Labores realizadas, hectáreas tratadas e insumos distintos de A y de B con la variación de A frente a B; rendimiento promedio de grano y biomasa de forraje promedio del lote y de cada período. |
| Insumos utilizados | Un par de tortas (A y B) por unidad: una en L y otra en kg cuando hay de los dos. |
| Labores por tipo | Barras de A y B por labor, la más frecuente primero. |
| Rendimiento por campaña y cultivo | Una fila por campaña y cultivo: a la izquierda la campaña y el cultivo, en el centro una barra de grano y otra de biomasa de forraje, y a la derecha su valor. Si un cultivo no tiene uno de los dos valores, esa barra no se dibuja. Las campañas de A y B están resaltadas con su letra. |
| dato de ejemplo | Valor ilustrativo, no registrado. En las barras se dibuja rayado y en las tablas dice "dato de ejemplo". Un valor vacío se muestra solo como "—", sin esa marca. |

**Cómo se ordena la pantalla.** Arriba, tres tarjetas en una misma línea: Lote, Período A y Período B. Debajo, los
indicadores en una fila. Desde 1280 px de ancho, **Insumos utilizados** y **Rendimiento por campaña y cultivo** quedan
lado a lado, y **Labores por tipo** va al lado de la segunda torta de insumos o, si hay una sola, en la fila siguiente a
todo el ancho. En pantallas más angostas cada gráfico ocupa todo el ancho, uno debajo del otro. En las tortas, un nombre
largo ocupa hasta dos líneas; si la torta es angosta, la lista de productos va debajo.

**A qué período pertenece una orden.** Las órdenes canceladas no se cuentan.

1. Si la orden tiene campaña, pertenece a esa campaña, sea cual sea su fecha.
2. Si no tiene campaña, pertenece a la campaña cuyas fechas contienen su fecha de emisión. Las campañas no tienen fechas
   cargadas, así que se toma la campaña agrícola de su nombre: del **1 de julio** del primer año al **30 de junio** del
   segundo ("2023/2024" va del 1 de julio de 2023 al 30 de junio de 2024; "Campaña 23-24" igual). Una campaña con un
   solo año ("2024") es la que termina el 30 de junio de ese año. Una campaña sin años en el nombre solo reúne las
   órdenes que la tienen cargada.
3. Un rango de fechas reúne todas las órdenes emitidas entre Desde y Hasta, ambos días incluidos, sea cual sea su campaña.

**Por qué una torta por unidad.** Los litros y los kilos no se pueden sumar: una torta que mezclara 20 L de herbicida
con 1000 kg de fertilizante mostraría proporciones sin sentido. Por eso cada unidad tiene su propio par de tortas. Las
unidades se agrupan: cc y ml se pasan a L; g y t se pasan a kg; cualquier otra unidad tiene su propia torta. La
cantidad de cada producto es la dosis por hectárea × las ha trabajadas del lote en la orden. Cada torta muestra los 6
productos con más cantidad y junta el resto en **Otros**.

**Valores de ejemplo de rendimiento.** Si una campaña del lote no tiene ningún rendimiento cargado en sus cultivos, el
tablero muestra un valor de ejemplo según el cultivo (por ejemplo, soja entre 2600 y 3800 kg/ha de grano; pasturas y
alfalfa entre 7000 y 13000 kg/ha de biomasa). El valor sale del lote, la campaña y el cultivo, así que no cambia al
recargar. Si la campaña no tiene cultivos cargados, se usa el cultivo de sus órdenes o "Sin cultivo cargado".

## Cómo se hace

**Comparar dos campañas**

1. Elige el **Lote**. El tablero propone como Período A la campaña más reciente con órdenes del lote y como Período B la
   anterior.
2. Cambia la **Campaña** de cualquiera de los dos períodos si quieres comparar otras.

**Comparar dos rangos de fechas**

1. En el período, pulsa **Fechas**: se completan Desde y Hasta con las fechas de la campaña elegida.
2. Ajusta **Desde** y **Hasta**.

**Ver los números de un gráfico**

1. Pulsa **Ver datos** en el gráfico: se abre su tabla con todos los valores, también los que la torta junta en Otros.
2. Pulsa **Ocultar datos** para cerrarla.

## Reglas y validaciones

| Situación | Qué muestra |
| --- | --- |
| Sin lote elegido | Elige un lote para ver sus gráficos. |
| El lote no tiene órdenes | Un aviso, y los rendimientos igual, con datos de ejemplo donde no hay registros. |
| Un período por fechas sin Desde o Hasta | Indica Desde y Hasta. |
| Desde posterior a Hasta | Desde debe ser anterior o igual a Hasta. |
| Una orden no se pudo leer completa | Cuenta en labores por su fecha, sin insumos ni superficie, y un aviso lo dice. |
| Falla la carga o tarda más de 30 segundos | El mensaje del error y el botón **Reintentar**. |
| B es cero y A no | La variación dice "Sin base en B". |

## Preguntas abiertas

- Qué indicadores quieren ver los ingenieros en un tablero real, y si las campañas deberían tener fechas propias de
  inicio y fin.

## Notas técnicas

- Sin rutas nuevas: `GET /work-orders?plotId=&limit=500&offset=` (todas las páginas, con `X-Total-Count`),
  `GET /work-orders/{id}` (de a 6 a la vez, para la campaña, el cultivo, las líneas y las ha del lote),
  `GET /plot-crops?plotId=` y los catálogos `clients`, `fields`, `plots`, `campaigns`, `crops`, `labor-types` e `inputs`.
- El cálculo es del navegador: `web/app/backoffice/dashboard.mjs`; la pantalla, `dashboard.jsx`; los gráficos son SVG
  propios, sin dependencias, con los colores `--brand-chart-*` de `brand.css` para el tema claro y el oscuro.
